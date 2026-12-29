// Production-mode verification of dynamic-route 404 status, ISR caching, rewrites,
// and in-play season revalidation against an isolated disposable copy and in-memory Postgres.
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { cp, mkdir, mkdtemp, readdir, readFile, rm, symlink, writeFile } from 'node:fs/promises';
import { createWriteStream } from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { setTimeout as delay } from 'node:timers/promises';
import { PGlite } from '@electric-sql/pglite';
import { drizzle } from 'drizzle-orm/pglite';
import { migrate } from 'drizzle-orm/pglite/migrator';
import { generateAssets } from './coachs-corner/assets.mjs';

const root = process.cwd();
const portReservation = createServer();
portReservation.listen(Number(process.env.ROUTES_TEST_PORT || 0), '127.0.0.1');
await once(portReservation, 'listening');
const port = portReservation.address().port;
await new Promise(resolve => portReservation.close(resolve));
const base = `http://127.0.0.1:${port}`;
const scratchParent = path.join(root, '.cache');
await mkdir(scratchParent, { recursive: true });
const scratch = await mkdtemp(path.join(scratchParent, 'dynamic-routes-verify-'));
const pg = new PGlite();
let next;
let sqlQueries = 0;
const log = createWriteStream(path.join(scratch, 'verification.log'));
let parsers;

const bridge = createServer(async (req, res) => {
    try {
        const chunks = [];
        for await (const chunk of req) chunks.push(chunk);
        const payload = JSON.parse(Buffer.concat(chunks).toString());
        const execute = async ({ query, params = [] }) => {
            sqlQueries++;
            return pg.query(query, params, { rowMode: 'array', parsers });
        };
        const result = payload.queries
            ? { results: await Promise.all(payload.queries.map(execute)) }
            : await execute(payload);
        res.writeHead(200, { 'content-type': 'application/json' });
        res.end(JSON.stringify(result));
    } catch (error) {
        res.writeHead(400, { 'content-type': 'application/json' });
        res.end(JSON.stringify({ message: error.message, code: error.code || 'XX000' }));
    }
});

const REVALIDATE_SECRET = 'routes-verify-secret';
const env = {
    ...process.env,
    NODE_ENV: 'production',
    NEXT_TELEMETRY_DISABLED: '1',
    DATABASE_URL: 'postgresql://test:test@localhost/test',
    DATABASE_URL_V2: 'postgresql://test:test@localhost/test',
    REVALIDATE_SECRET,
};

const launch = (args) => {
    const child = spawn(process.execPath, args, { cwd: scratch, env, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] });
    child.stdout.pipe(log, { end: false });
    child.stderr.pipe(log, { end: false });
    return child;
};

async function listFiles(dir) {
    try {
        const entries = await readdir(dir, { withFileTypes: true });
        const files = await Promise.all(entries.map(entry => {
            const full = path.join(dir, entry.name);
            return entry.isDirectory() ? listFiles(full) : [full];
        }));
        return files.flat().sort();
    } catch {
        return [];
    }
}

const routeCacheFiles = () => listFiles(path.join(scratch, '.next/server/route-cache'));
const dataCacheFiles = () => listFiles(path.join(scratch, '.next/cache/fetch-cache'));

const results = [];
let failed = false;
async function check(label, fn) {
    try {
        await fn();
        results.push(label);
        console.log(`PASS ${label}`);
    } catch (error) {
        failed = true;
        console.error(`FAIL ${label}\n  ${error instanceof Error ? error.message : String(error)}`);
        throw error;
    }
}

const seedSql = `
    insert into league.seasons values
        (2026, '2025–26', 'complete'),
        (2027, '2026–27', 'complete');
    insert into league.owners (id, name) values (1, 'Owner Five'), (2, 'Owner Six');
    insert into league.franchises (id, display_name, logo_url, first_season) values
        (5, 'Jagrtown Ice Fellas', '/jagrlogo.png', 2020),
        (6, 'Hooterville Honkers', '/hhlogo.png', 2020);
    insert into league.team_seasons
        (id, season_year, franchise_id, owner_id, name, fantrax_name, abbreviation, division, division_rank, wins, losses, ties, fpts_for, fpts_against)
    values
        (50, 2026, 5, 1, 'Jagrtown Ice Fellas', 'Jagrtown Ice Fellas', 'JAGR', 1, 1, 15, 5, 0, 1500, 1200),
        (60, 2026, 6, 2, 'Hooterville Honkers', 'Hooterville Honkers', 'HH', 1, 2, 12, 8, 0, 1400, 1300),
        (51, 2027, 5, 1, 'Jagrtown Ice Fellas', 'Jagrtown Ice Fellas', 'JAGR', 1, 1, 10, 2, 0, 1100, 900),
        (61, 2027, 6, 2, 'Hooterville Honkers', 'Hooterville Honkers', 'HH', 1, 2, 8, 4, 0, 1000, 950);
    insert into league.matchups
        (season_year, stage, round, bracket, slot, away_team_season_id, home_team_season_id, away_score, home_score, winner_team_season_id)
    values
        (2026, 'playoff', 1, 'championship', 1, 60, 50, 110, 140, 50);
    insert into league.players values ('003fj', 'Connor McDavid');
    insert into league.player_seasons (player_id, season_year, team_season_id, positions, nhl_team, fpts, fpg, games_played)
    values ('003fj', 2026, 50, array['C'], 'EDM', 410, 5.1, 80);
    insert into league.championship_rosters values (2026, '003fj');
    insert into league.coachs_corner_episodes (slug, title, season, week, script, duration_ms, published_at)
    values (
        '2027-week-6-recap',
        'Week 6 Recap',
        2027,
        6,
        E'---\ntitle: Week 6 Recap\nseason: 2027\nweek: 6\n---\nDON: Welcome to the show.\n\nRON: Good evening.',
        12000,
        now()
    );
`;

const refreshViews = async () => {
    for (const view of ['season_results', 'player_careers', 'franchise_records']) {
        await pg.exec(`refresh materialized view league.${view};`);
    }
};

try {
    await migrate(drizzle(pg), { migrationsFolder: path.join(root, 'db/migrations'), migrationsSchema: 'league' });
    await pg.exec(seedSql);
    await refreshViews();
    parsers = Object.fromEntries((await pg.query('select oid from pg_type')).rows.map(({ oid }) => [oid, value => value]));
    bridge.listen(0, '127.0.0.1');
    await once(bridge, 'listening');
    await generateAssets(root);

    for (const dir of ['app', 'components', 'db', 'league', 'lib', 'scripts']) {
        await cp(path.join(root, dir), path.join(scratch, dir), { recursive: true });
    }
    for (const file of ['package.json', 'package-lock.json', 'tsconfig.json', 'next-env.d.ts', 'next.config.ts', 'postcss.config.mjs', 'tailwind.config.ts', '.eslintrc.js']) {
        await cp(path.join(root, file), path.join(scratch, file));
    }
    for (const dir of ['node_modules', 'public', 'assets']) {
        await symlink(path.join(root, dir), path.join(scratch, dir), process.platform === 'win32' ? 'junction' : 'dir');
    }
    const driver = path.join(scratch, 'lib/data/db.ts');
    await writeFile(driver, (await readFile(driver, 'utf8'))
        .replace('import { neon }', 'import { neon, neonConfig }')
        .replace('let db:', `neonConfig.fetchEndpoint = () => 'http://127.0.0.1:${bridge.address().port}/sql';\n\nlet db:`));

    console.log(`Building isolated production copy: ${scratch}`);
    const build = launch([path.join(root, 'node_modules/next/dist/bin/next'), 'build']);
    assert.equal((await once(build, 'exit'))[0], 0, `Build failed; see ${path.join(scratch, 'verification.log')}`);

    next = launch([path.join(root, 'node_modules/next/dist/bin/next'), 'start', '--hostname', '127.0.0.1', '--port', String(port)]);
    for (let attempt = 0; attempt < 120; attempt++) {
        assert.equal(next.exitCode, null, 'Production test server exited before it became ready');
        try { if ((await fetch(`${base}/awards/Jagr_Cup`)).ok) break; } catch { /* starting */ }
        if (attempt === 119) throw new Error('Production server did not become ready');
        await delay(500);
    }

    await check('unknown params covered by the fix return 404 with no-store and write no ISR cache entry', async () => {
        // Warm the single shared /_not-found route-cache entry once so we can verify unknown params add zero files.
        await (await fetch(`${base}/__not-found-warmup`)).text();
        const beforeFiles = new Set(await routeCacheFiles());
        for (const p of ['/player/zz12086', '/teams/9999', '/season/1800', '/awards/Not_An_Award', '/coachs-corner/Not_An_Episode!', '/records/game/not-a-game-1']) {
            const first = await fetch(`${base}${p}`);
            await first.text();
            const cc = first.headers.get('cache-control') ?? '';
            assert.equal(first.status, 404, `${p} expected 404, got ${first.status}`);
            assert.equal(cc, 'private, no-cache, no-store, max-age=0, must-revalidate', `${p} Cache-Control was "${cc}"`);
            assert.doesNotMatch(cc, /s-maxage/, `${p} must not carry s-maxage`);
        }
        const addedFiles = (await routeCacheFiles()).filter(f => !beforeFiles.has(f));
        assert.deepEqual(addedFiles, [], `Unknown params added route-cache files: ${addedFiles.join(', ')}`);
    });

    await check('well-formed unknown player ID and episode slug return 404, and unknown episode slug writes no Data Cache entry', async () => {
        const playerRes = await fetch(`${base}/player/zzzzz`);
        await playerRes.text();
        assert.equal(playerRes.status, 404, `/player/zzzzz expected 404, got ${playerRes.status}`);

        // Warm the published episode archive first, then verify an unknown well-formed slug adds no Data Cache file or query.
        const knownEpisode = await fetch(`${base}/coachs-corner/2027-week-6-recap`);
        await knownEpisode.text();
        assert.equal(knownEpisode.status, 200);

        const dataBefore = new Set(await dataCacheFiles());
        const queriesBefore = sqlQueries;
        const epRes = await fetch(`${base}/coachs-corner/not-an-episode-3`);
        await epRes.text();
        assert.equal(epRes.status, 404, `/coachs-corner/not-an-episode-3 expected 404, got ${epRes.status}`);
        const addedData = (await dataCacheFiles()).filter(f => !dataBefore.has(f));
        assert.deepEqual(addedData, [], `Unknown episode slug added Data Cache files: ${addedData.join(', ')}`);
        assert.equal(sqlQueries, queriesBefore, 'Unknown episode slug should not query Postgres when published list is warm');
    });

    await check('a known game ID returns 200 and caches its matchup record page on the first visit', async () => {
        const first = await fetch(`${base}/records/game/-20190100`);
        await first.text();
        assert.equal(first.status, 200, `/records/game/-20190100 first hit expected 200, got ${first.status}`);
        const second = await fetch(`${base}/records/game/-20190100`);
        await second.text();
        assert.equal(second.status, 200, `/records/game/-20190100 second hit expected 200, got ${second.status}`);
        assert.equal(second.headers.get('x-nextjs-cache'), 'HIT', `/records/game/-20190100 second hit expected x-nextjs-cache=HIT, got ${second.headers.get('x-nextjs-cache')}`);
    });

    await check('known params return 200 and cache on repeat requests', async () => {
        for (const p of ['/player/003fj', '/teams/5', '/season/2026', '/awards/Jagr_Cup', '/coachs-corner/2027-week-6-recap', '/compare/teams', '/records']) {
            const first = await fetch(`${base}${p}`);
            await first.text();
            assert.equal(first.status, 200, `${p} first hit expected 200, got ${first.status}`);
            const second = await fetch(`${base}${p}`);
            await second.text();
            assert.equal(second.status, 200, `${p} second hit expected 200, got ${second.status}`);
            assert.equal(second.headers.get('x-nextjs-cache'), 'HIT', `${p} second hit expected x-nextjs-cache=HIT, got ${second.headers.get('x-nextjs-cache')}`);
        }
    });

    await check('pages and link previews built on demand set a one-day lifetime', async () => {
        // Next adds a suffix to the season preview's address, because its page is in a route group.
        const season = await (await fetch(`${base}/season/2026`)).text();
        const seasonPreview = season.match(/\/season\/2026\/opengraph-image[^"?]*/)?.[0];
        assert.ok(seasonPreview, '/season/2026 should name its link preview');
        for (const p of ['/player/003fj', '/player/003fj/opengraph-image', '/records/game/-20190100', '/coachs-corner/2027-week-6-recap',
            '/coachs-corner/2027-week-6-recap/opengraph-image', '/teams/5/opengraph-image', seasonPreview]) {
            const res = await fetch(`${base}${p}`);
            await res.arrayBuffer();
            assert.equal(res.status, 200, `${p} expected 200, got ${res.status}`);
            const cc = res.headers.get('cache-control') ?? '';
            assert.match(cc, /s-maxage=86400\b/, `${p} Cache-Control was "${cc}"`);
        }
    });

    await check('robots.txt is served as plain text', async () => {
        const res = await fetch(`${base}/robots.txt`);
        assert.equal(res.status, 200, `/robots.txt expected 200, got ${res.status}`);
        assert.match(res.headers.get('content-type') ?? '', /^text\/plain/);
        assert.equal(await res.text(), await readFile(path.join(root, 'public/robots.txt'), 'utf8'));
    });

    await check('redirects, link previews, and public Coach\'s Corner media are unaffected by rewrites', async () => {
        const wrapped = await fetch(`${base}/player/*003fj*`, { redirect: 'manual' });
        assert.equal(wrapped.status, 308, `wrapped player ID expected 308, got ${wrapped.status}`);
        assert.equal(wrapped.headers.get('location'), '/player/003fj');

        for (const p of ['/teams/stats', "/awards/Prime_Minister's_Trophy", '/awards/Prime_Ministers_Trophy', '/awards/Prime_Minister%E2%80%99s_Trophy', '/player/003fj/opengraph-image', '/coachs-corner/2027-week-6-recap/opengraph-image', '/coachs-corner/coachs_corner_theme.mp3']) {
            const res = await fetch(`${base}${p}`);
            await res.arrayBuffer();
            assert.equal(res.status, 200, `${p} expected 200, got ${res.status}`);
        }
    });

    await check('in-play season redirects to /, and all dynamic routes serve fresh pages after revalidateTag(LEAGUE_TAG)', async () => {
        const before = await fetch(`${base}/season/2027`, { redirect: 'manual' });
        assert.ok([307, 308].includes(before.status), `/season/2027 expected redirect, got ${before.status}`);
        assert.equal(before.headers.get('location'), '/', `/season/2027 expected redirect to /, got ${before.headers.get('location')}`);

        // Publish 2027 by recording its championship matchup, refreshing views, and triggering revalidateTag(LEAGUE_TAG).
        await pg.exec(`
            insert into league.matchups
                (season_year, stage, round, bracket, slot, away_team_season_id, home_team_season_id, away_score, home_score, winner_team_season_id)
            values
                (2027, 'playoff', 1, 'championship', 1, 61, 51, 95, 130, 51);
            insert into league.championship_rosters values (2027, '003fj');
        `);
        await refreshViews();
        const reval = await fetch(`${base}/api/revalidate`, {
            method: 'POST',
            headers: { authorization: `Bearer ${REVALIDATE_SECRET}` },
        });
        assert.equal(reval.status, 200, `revalidate expected 200, got ${reval.status}`);

        const after = await fetch(`${base}/season/2027`, { redirect: 'manual' });
        const html = await after.text();
        assert.equal(after.status, 200, `/season/2027 after publishing expected 200, got ${after.status}`);
        assert.match(html, /Jagrtown Ice Fellas/, '/season/2027 should render the published champion');

        for (const p of ['/season/2026', '/teams/5', '/awards/Jagr_Cup']) {
            const res = await fetch(`${base}${p}`);
            await res.text();
            assert.equal(res.status, 200, `${p} after revalidateTag expected 200, got ${res.status}`);
        }
    });

    await check('Compare teams serves its cached page until its tags expire, then shows a newly stored game', async () => {
        const meetings = async () => {
            const res = await fetch(`${base}/compare/teams`);
            const html = await res.text();
            assert.equal(res.status, 200, `/compare/teams expected 200, got ${res.status}`);
            return { cache: res.headers.get('x-nextjs-cache'), count: Number(html.match(/>(\d+) meetings/)?.[1]) };
        };
        const { count } = await meetings();
        assert.ok(count > 0, 'The cached HTML should hold the default pair\'s regular-season meetings');
        await pg.exec(`
            insert into league.matchups
                (season_year, stage, round, bracket, slot, away_team_season_id, home_team_season_id, away_score, home_score, winner_team_season_id)
            values
                (2027, 'regular', 1, 'championship', 1, 61, 51, 88, 97, 51);
        `);
        assert.deepEqual(await meetings(), { cache: 'HIT', count }, 'The page should stay cached until its tags expire');

        const reval = await fetch(`${base}/api/revalidate`, { method: 'POST', headers: { authorization: `Bearer ${REVALIDATE_SECRET}` } });
        assert.equal(reval.status, 200, `revalidate expected 200, got ${reval.status}`);
        assert.equal((await meetings()).count, count + 1, 'The page should count the new game after its tags expire');
        assert.deepEqual(await meetings(), { cache: 'HIT', count: count + 1 }, 'The new page should be cached');
    });

    await check('the record book serves its cached page for any address until its tags expire, and filters through /api/records', async () => {
        const page = async (query = '') => {
            const res = await fetch(`${base}/records${query}`);
            const html = await res.text();
            assert.equal(res.status, 200, `/records${query} expected 200, got ${res.status}`);
            return { cache: res.headers.get('x-nextjs-cache'), renamed: html.includes('Renamed Honkers') };
        };
        await page();
        await pg.exec("update league.team_seasons set name = 'Renamed Honkers' where franchise_id = 6");
        for (const query of ['', '?category=players&stat=goals', '?team=5']) {
            assert.deepEqual(await page(query), { cache: 'HIT', renamed: false }, `/records${query} should stay cached until its tags expire`);
        }
        const reval = await fetch(`${base}/api/revalidate`, { method: 'POST', headers: { authorization: `Bearer ${REVALIDATE_SECRET}` } });
        assert.equal(reval.status, 200, `revalidate expected 200, got ${reval.status}`);
        assert.equal((await page()).renamed, true, 'The page should show the new name after its tags expire');
        assert.deepEqual(await page(), { cache: 'HIT', renamed: true }, 'The new page should be cached');

        const filtered = await fetch(`${base}/api/records?team=5`);
        const { team, records } = await filtered.json();
        assert.match(filtered.headers.get('cdn-cache-control') ?? '', /s-maxage/);
        assert.equal(team, 5);
        assert.deepEqual([...new Set(records.find(record => record.id === 'season-points').entries.map(entry => entry.team))], [5]);
    });

    console.log(`All ${results.length} dynamic-route production checks passed.`);
} finally {
    next?.kill();
    bridge.closeAllConnections();
    await new Promise(resolve => bridge.close(resolve));
    await pg.close();
    log.end();
    if (!failed) await rm(scratch, { recursive: true, force: true }).catch(() => {});
    else console.error(`Preserved failing scratch copy at ${scratch}`);
}
