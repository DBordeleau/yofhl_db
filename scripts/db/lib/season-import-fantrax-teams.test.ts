import assert from 'node:assert/strict';
import { rmSync } from 'node:fs';
import path from 'node:path';
import test, { type TestContext } from 'node:test';
import * as schema from '@/db/schema';
import { liveFantraxLeague, loadLeagueConfig, type LeagueConfig } from './league-config';
import { dataCopy, fixtureConfig, seasonImportLeague } from './testing/season-import-league';

// Each season's Fantrax league and team IDs are kept in its fantrax block in league.yml, and every season
// import loads them into league.fantrax_teams. Each test runs the import of the invented league in
// season-import-fixture/, whose 2025–26 block maps its six Fantrax teams, with a loaded copy of its configuration.

// the fixture league with a 2026–27 block mapping `teams`
const withLiveBlock = (teams: Record<string, number>): LeagueConfig => {
    const config = fixtureConfig();
    config.seasons[2027] = { fantrax: { league: 'fixtureleague002', teams } };
    return config;
};

async function fantraxLeague(t: TestContext) {
    const { db, run } = await seasonImportLeague(t);
    const storedTeams = async () =>
        (await db.select().from(schema.fantraxTeams))
            .map((row) => [row.seasonYear, row.fantraxLeagueId, row.fantraxTeamId, row.franchiseId])
            .sort((a, b) => String(a).localeCompare(String(b)));
    return { db, run, storedTeams };
}

test("a season's fantrax block maps its Fantrax teams to franchises", async (t) => {
    const { run, storedTeams } = await fantraxLeague(t);
    assert.ok((await run({ config: withLiveBlock({ fxlive0000000001: 1, fxlive0000000002: 2 }) })).ok);
    assert.deepEqual(await storedTeams(), [
        [2026, 'fixtureleague001', 'fxteamash0000001', 1],
        [2026, 'fixtureleague001', 'fxteambrim000002', 2],
        [2026, 'fixtureleague001', 'fxteamcob0000003', 3],
        [2026, 'fixtureleague001', 'fxteamdun0000004', 4],
        [2026, 'fixtureleague001', 'fxteamelm0000005', 5],
        [2026, 'fixtureleague001', 'fxteamfern000006', 6],
        [2027, 'fixtureleague002', 'fxlive0000000001', 1],
        [2027, 'fixtureleague002', 'fxlive0000000002', 2],
    ]);
});

test("an import of named seasons loads every season's Fantrax teams without creating the seasons it leaves out", async (t) => {
    const { db, run, storedTeams } = await fantraxLeague(t);
    assert.ok((await run({ config: withLiveBlock({ fxlive0000000001: 1, fxlive0000000002: 2 }), seasons: [2026] })).ok);
    assert.deepEqual((await storedTeams()).filter((row) => row[0] === 2027).map((row) => row[2]), ['fxlive0000000001', 'fxlive0000000002']);
    assert.deepEqual((await db.select().from(schema.seasons)).map((s) => s.year), [2026], 'the archive has no 2026–27 season row');
    assert.deepEqual([...new Set((await db.select().from(schema.teamSeasons)).map((ts) => ts.seasonYear))], [2026], 'the archive has no 2026–27 team season rows');
});

test('re-running the import leaves the same rows, and follows league.yml when a team is removed', async (t) => {
    const { run, storedTeams } = await fantraxLeague(t);
    const twoSeasons = () => withLiveBlock({ fxlive0000000001: 1, fxlive0000000002: 2 });
    assert.ok((await run({ config: twoSeasons() })).ok);
    const first = await storedTeams();
    assert.ok((await run({ config: twoSeasons() })).ok);
    assert.deepEqual(await storedTeams(), first);

    const oneTeam = withLiveBlock({ fxlive0000000001: 1 });
    delete oneTeam.seasons[2026].fantrax;
    assert.ok((await run({ config: oneTeam })).ok);
    assert.deepEqual(await storedTeams(), [[2027, 'fixtureleague002', 'fxlive0000000001', 1]]);
});

test('a Fantrax team mapped to a franchise league.yml does not list stops the import', async (t) => {
    const { run } = await fantraxLeague(t);
    assert.deepEqual(await run({ config: withLiveBlock({ fxlive0000000001: 1, fxlive0000000013: 13 }) }), {
        ok: false,
        errors: ['2026–27: Fantrax team fxlive0000000013 is mapped to franchise 13, which isn\'t in league.yml\'s franchises'],
    });
});

test('two Fantrax teams mapped to one franchise in a season stop the import', async (t) => {
    const { run } = await fantraxLeague(t);
    assert.deepEqual(await run({ config: withLiveBlock({ fxlive0000000001: 1, fxlive0000000002: 1 }) }), {
        ok: false,
        errors: ['2026–27: Fantrax teams fxlive0000000001 and fxlive0000000002 are both mapped to franchise 1'],
    });
});

test("league.yml's own fantrax blocks map to its franchises", async (t) => {
    const { run, storedTeams } = await fantraxLeague(t);
    const config = loadLeagueConfig('league/league.yml');
    // with no CSVs, every season with a fantrax block is opened from it
    const noCsvs = dataCopy(t, (dir) => {
        for (const file of ['Player Stats', 'Team Stats', 'Playoffs']) rmSync(path.join(dir, `2025-2026 ${file}.csv`));
    });
    const result = await run({ config, dataDir: noCsvs });
    assert.ok(result.ok, JSON.stringify(result));
    const rows = await storedTeams();
    assert.ok(rows.some((row) => row[0] === 2027), 'the 2026–27 season has its Fantrax IDs');
    // 2025–26's block, for the award vote's rehearsal, maps every franchise that played it
    const played2026 = config.franchises.filter((franchise) => franchise.eras.some((era) => era.from <= 2026 && (era.to ?? Infinity) >= 2026)).map((franchise) => franchise.id);
    assert.deepEqual(rows.filter((row) => row[0] === 2026).map((row) => row[3] as number).sort((a, b) => a - b), played2026.sort((a, b) => a - b));
    // and the live season is still the latest season with a block
    assert.equal(liveFantraxLeague(config), 'rf5o9cu2mutybszr');
});
