// The production live season over Fantrax: what a refresh publishes, and what pages read afterwards. The live
// season's rules are covered over the in-memory source (live-season.test.ts) and Fantrax's response checks in
// fantrax-client.test.ts; this covers only the saved snapshot and Next's caches, which need Fantrax and Next stand-ins.
import assert from 'node:assert/strict';
import test from 'node:test';
import { LEAGUE_TAG } from '../data/cache-tags';
import { disposableLeague } from '../testing/disposable-league';
import { FANTRAX_CURRENT_TAG } from './cache-policy';
import type { SavedLiveSeason } from './fantrax-client';
import type { LiveSeason } from './live-season';
import { fakeFantrax as fantrax, LEAGUE, SEED } from './testing/fake-fantrax';

test('a refresh publishes the live season without touching archive caches, and a failed save keeps the last snapshot', async t => {
    let settled = false, network = 0;
    const league = await disposableLeague(t, { app: true, nextCache: true, seed: SEED, fetch: fantrax(() => settled, () => network++) });
    const { client } = league;
    const now = Date.parse('2026-10-18T22:00:00Z');
    const { getLiveSeason, getWeekScores, refreshLiveSeason } = await import('./live-season');
    const { getBannerSeasons } = await import('../data/league');
    t.mock.method(Date, 'now', () => now);
    // The franchises have no team seasons yet, so the live teams fall back to their Fantrax names.
    t.mock.method(console, 'warn', () => {});
    const refresh = async () => {
        const { result, revalidatedTags } = await league.runAsRoute('/api/cron/fantrax', refreshLiveSeason);
        assert.deepEqual(revalidatedTags, [FANTRAX_CURRENT_TAG]);
        return result;
    };
    const season = async () => {
        const result = await getLiveSeason({ now });
        assert.equal(result.status, 'available');
        return (result as { value: LiveSeason }).value;
    };
    const savedSnapshot = async () => (await client.query<{ data: SavedLiveSeason }>('select data from league.fantrax_snapshots')).rows[0].data;

    assert.equal((await season()).weeks[0].phase, 'active');
    assert.equal((await getWeekScores(1))?.matchups[0].away.score, 10);
    // An archive page's read, which nothing in the live season reads again.
    const cachedBefore = new Set(league.cacheEntries().keys());
    await getBannerSeasons();
    const [archived] = [...league.cacheEntries().keys()].filter(key => !cachedBefore.has(key));
    settled = true;
    assert.equal((await refresh()).seasonYear, 2027);
    const afterRefresh = network;
    const live = await season();
    assert.equal(live.weeks[0].phase, 'final', 'the new standings settle week 1');
    assert.equal((await getWeekScores(1))?.matchups[0].away.score, 20, 'new standings cannot expose older scores');
    assert.equal(live.leaders.status === 'available' && live.leaders.value.players[0].points, 20);
    assert.equal(live.rosterStats.status === 'available' && live.rosterStats.value.players.p.points, 20);
    assert.equal(network, afterRefresh, 'the published snapshot serves without repeated Fantrax requests');
    assert.ok(league.cacheEntries().has(archived), 'the refresh leaves archived entries cached');

    const saved = await savedSnapshot();
    // A capture that changed something, which the failed save then keeps from the saved snapshot.
    settled = false;
    league.failNextQuery('insert into league.fantrax_snapshots', Error('save failed'));
    await assert.rejects(refresh(), /save failed/);
    assert.deepEqual(await savedSnapshot(), saved);
});

test('an overlapping older refresh cannot overwrite a newer snapshot', async t => {
    // The older refresh's league info is held back until the newer refresh has saved.
    let reachHold: () => void, release: () => void;
    const reached = new Promise<void>(resolve => reachHold = resolve);
    let hold: Promise<void> | null = new Promise(resolve => release = resolve);
    const fetchFantrax = fantrax(() => false);
    const league = await disposableLeague(t, { app: true, nextCache: true, seed: SEED, fetch: async (input, options) => {
        if (hold && new URL(String(input)).pathname.endsWith('/getLeagueInfo')) {
            const held = hold;
            hold = null;
            reachHold();
            await held;
        }
        return fetchFantrax(input, options);
    } });
    const { refreshLiveSeason } = await import('./live-season');
    t.mock.method(Date, 'now', () => Date.parse('2026-10-18T22:00:00Z'));
    t.mock.method(console, 'warn', () => {});

    const older = league.runAsRoute('/api/cron/fantrax', refreshLiveSeason);
    await reached;
    // Capture times are the real clock's; let it move on so the newer capture is strictly later.
    await new Promise(resolve => setTimeout(resolve, 5));
    const newer = await league.runAsRoute('/api/cron/fantrax', refreshLiveSeason);
    release!();
    const overlapped = await older;
    assert.ok(overlapped.result.fetchedAt < newer.result.fetchedAt);
    const stored = (await league.client.query<{ data: SavedLiveSeason }>('select data from league.fantrax_snapshots')).rows;
    assert.deepEqual(stored.map(row => row.data.source.fetchedAt), [newer.result.fetchedAt]);
});

test('the live season reads the Fantrax league and teams of the latest season in league.fantrax_teams', async t => {
    const requestedLeagues = new Set<string | null>();
    const fetchFantrax = fantrax(() => false);
    await disposableLeague(t, { app: true, nextCache: true, seed: `
        insert into league.franchises (id, display_name, first_season) values (1, 'One', 2026), (2, 'Two', 2026);
        insert into league.fantrax_teams values
            (2026, 'league26', 'a', 2), (2026, 'league26', 'b', 1),
            (2027, '${LEAGUE}', 'a', 1), (2027, '${LEAGUE}', 'b', 2);
    `, fetch: async (input, options) => {
        const url = new URL(String(input));
        if (url.searchParams.has('leagueId')) requestedLeagues.add(url.searchParams.get('leagueId'));
        return fetchFantrax(input, options);
    } });
    const now = Date.parse('2026-10-18T22:00:00Z');
    const { getLiveSeason } = await import('./live-season');
    t.mock.method(Date, 'now', () => now);
    t.mock.method(console, 'warn', () => {});
    const result = await getLiveSeason({ now });
    assert.equal(result.status, 'available');
    const live = (result as { value: LiveSeason }).value;
    // 2026 maps the same Fantrax teams to the other franchises.
    assert.deepEqual(live.teams.map(team => [team.id, team.franchiseId]), [['a', 1], ['b', 2]]);
    assert.equal(live.fantraxLeagueId, LEAGUE);
    assert.deepEqual([...requestedLeagues], [LEAGUE]);
});

test('manual final weeks persist independently of archive seasons and are scoped to the league, season and week', async t => {
    const league = await disposableLeague(t, { app: true, nextCache: true, seed: `${SEED}
        insert into league.fantrax_final_weeks (league_id, season_year, period) values
            ('another-league', 2027, 1), ('${LEAGUE}', 2026, 1), ('${LEAGUE}', 2027, 2);
    `, fetch: fantrax(() => false) });
    const { setWeekFinal } = await import('./live-season');
    t.mock.method(Date, 'now', () => Date.parse('2026-10-18T22:00:00Z'));
    t.mock.method(console, 'warn', () => {});
    const mark = (final: boolean) => league.runAsRoute('/api/admin/fantrax', () => setWeekFinal(1, final));
    const finals = async () => (await league.client.query<{ league_id: string; season_year: number; period: number }>(
        'select league_id, season_year, period from league.fantrax_final_weeks order by league_id, season_year, period')).rows;
    const others = [
        { league_id: 'another-league', season_year: 2027, period: 1 },
        { league_id: LEAGUE, season_year: 2026, period: 1 },
        { league_id: LEAGUE, season_year: 2027, period: 2 },
    ];

    await mark(true); await mark(true);
    assert.deepEqual(await finals(), [others[0], others[1], { league_id: LEAGUE, season_year: 2027, period: 1 }, others[2]]);
    await mark(false);
    assert.deepEqual(await finals(), others);
});

test('one read of the live season looks up the saved snapshot once, in season, preseason and fresh', async t => {
    let now = Date.parse('2026-10-18T22:00:00Z');
    const league = await disposableLeague(t, { app: true, nextCache: true, seed: SEED, fetch: fantrax(() => false) });
    const { getLiveSeason, refreshLiveSeason } = await import('./live-season');
    t.mock.method(Date, 'now', () => now);
    t.mock.method(console, 'warn', () => {});
    await league.runAsRoute('/api/cron/fantrax', refreshLiveSeason);
    const snapshotLookups = () => league.cacheReads().filter(read => read.key.includes('fantrax-saved-snapshot')).length;
    const read = async (fresh = false) => {
        const before = snapshotLookups();
        const result = await getLiveSeason({ now, fresh });
        assert.equal(result.status, 'available');
        return { live: (result as { value: LiveSeason }).value, lookups: snapshotLookups() - before };
    };

    const inSeason = await read();
    assert.equal(inSeason.live.currentWeek.phase, 'active');
    assert.equal(inSeason.live.scores.status === 'available' && inSeason.live.scores.value?.matchups[0].away.score, 10);
    assert.equal(inSeason.live.leaders.status === 'available' && inSeason.live.leaders.value.players[0].points, 20);
    assert.equal(inSeason.live.rosterStats.status === 'available' && inSeason.live.rosterStats.value.players.p.points, 20);
    assert.equal(inSeason.lookups, 1);

    now = Date.parse('2026-10-01T12:00:00Z');
    const preseason = await read();
    assert.equal(preseason.live.currentWeek.phase, 'upcoming');
    assert.equal(preseason.lookups, 1);

    // The keepers pages' read: the core comes straight from Fantrax, the rest from the saved snapshot.
    now = Date.parse('2026-10-18T22:00:00Z');
    const fresh = await read(true);
    assert.equal(fresh.live.leaders.status === 'available' && fresh.live.leaders.value.players[0].points, 20);
    assert.equal(fresh.lookups, 1);
});

test('a refresh and a final week keep the saved snapshot and final weeks rows in their stored shape', async t => {
    const league = await disposableLeague(t, { app: true, nextCache: true, seed: SEED, fetch: fantrax(() => false) });
    const { setWeekFinal } = await import('./live-season');
    t.mock.method(Date, 'now', () => Date.parse('2026-10-18T22:00:00Z'));
    // Marking a week final refreshes first, so this one route saves both.
    await league.runAsRoute('/api/admin/fantrax', () => setWeekFinal(1, true));
    const { data } = (await league.client.query<{ data: SavedLiveSeason }>('select data from league.fantrax_snapshots')).rows[0];
    // Every capture time is when the test ran, so only its form is checked.
    const stored = JSON.parse(JSON.stringify(data, (key, value) => {
        if (key !== 'fetchedAt') return value;
        assert.ok(!Number.isNaN(Date.parse(value)), `fetchedAt ${value}`);
        return 'captured';
    }));
    // Raw Fantrax responses, in Fantrax's own periods and dates; only the season year is converted. Week scores
    // are keyed and labelled by period.
    assert.deepEqual(stored, {
        source: {
            fetchedAt: 'captured',
            info: {
                seasonYear: 2027, teamInfo: { a: { name: 'A' }, b: { name: 'B' } }, rosterPeriods: [],
                playoffs: { numPlayoffTeams: 6, lastRegularSeasonPeriod: 1, firstPlayoffPeriod: 2 },
                scoringPeriods: [{ number: 1, startDate: '2026-10-12T13:00:00-0400', endDate: '2026-10-19T18:59:59-0400' },
                    ...[2, 3, 4].map(number => ({ number, startDate: `2026-11-0${number}T13:00:00-0400`, endDate: `2026-11-0${number}T18:59:59-0400` }))],
                matchups: [{ period: 1, matchupList: [{ away: { id: 'a' }, home: { id: 'b' } }] }],
            },
            rosters: { period: 1, rosters: {} },
            standings: [{ teamId: 'a', rank: 1, points: '0-0-0' }, { teamId: 'b', rank: 2, points: '0-0-0' }],
        },
        scores: { 1: { fetchedAt: 'captured', period: 1, matchups: [{ away: { teamId: 'a', score: 10, gamesPlayed: 1 }, home: { teamId: 'b', score: 5, gamesPlayed: 1 } }] } },
        leaders: { fetchedAt: 'captured', players: [{ id: 'p', name: 'Player', position: 'C', points: 20, perGame: 10, teamId: 'a', team: 'A' }] },
        rosterStats: { fetchedAt: 'captured', players: { p: { points: 20, perGame: 10 } } },
    });
    const finals = await league.client.query<{ league_id: string; season_year: number; period: number }>('select * from league.fantrax_final_weeks');
    assert.deepEqual(finals.fields.map(field => field.name), ['league_id', 'season_year', 'period', 'marked_at']);
    assert.deepEqual(finals.rows.map(({ league_id, season_year, period }) => ({ league_id, season_year, period })), [{ league_id: LEAGUE, season_year: 2027, period: 1 }]);
});

test('a capture that matches the saved snapshot apart from its capture times saves nothing and expires nothing; any other difference publishes', async t => {
    // A field no page reads still counts: one more game played in week 1.
    let gamesPlayed = 1;
    const fetchFantrax = fantrax(() => false);
    const league = await disposableLeague(t, { app: true, nextCache: true, seed: SEED, fetch: async (input, options) => {
        const response = await fetchFantrax(input, options);
        if (!new URL(String(input)).pathname.endsWith('/getMatchupScores')) return response;
        const scores = await response.json();
        scores.matchups[0].home.gamesPlayed = gamesPlayed;
        return Response.json(scores);
    } });
    const { refreshLiveSeason } = await import('./live-season');
    t.mock.method(Date, 'now', () => Date.parse('2026-10-18T22:00:00Z'));
    t.mock.method(console, 'warn', () => {});
    const savedSnapshot = async () => (await league.client.query<{ data: SavedLiveSeason }>('select data from league.fantrax_snapshots')).rows[0].data;
    const refresh = async () => {
        // Capture times are the real clock's; let it move on so every one of them differs from the last capture's.
        await new Promise(resolve => setTimeout(resolve, 5));
        return league.runAsRoute('/api/cron/fantrax', refreshLiveSeason);
    };

    const first = await refresh();
    assert.equal(first.result.changed, true);
    assert.deepEqual(first.revalidatedTags, [FANTRAX_CURRENT_TAG]);
    const saved = await savedSnapshot();
    const again = await refresh();
    assert.ok(again.result.fetchedAt > first.result.fetchedAt);
    assert.deepEqual([again.result.changed, again.result.seasonYear], [false, 2027]);
    assert.deepEqual(again.revalidatedTags, []);
    assert.deepEqual(await savedSnapshot(), saved, 'the saved snapshot keeps its capture time');

    gamesPlayed = 2;
    const changed = await refresh();
    assert.equal(changed.result.changed, true);
    assert.deepEqual(changed.revalidatedTags, [FANTRAX_CURRENT_TAG]);
    const published = await savedSnapshot();
    assert.equal(published.source.fetchedAt, changed.result.fetchedAt);
    assert.equal(published.scores[1].matchups[0].home.gamesPlayed, 2);
});

test('a finished week shows only scores fetched after it ended, from the saved snapshot once a refresh has run since', async t => {
    let settled = false, network = 0;
    const league = await disposableLeague(t, { app: true, nextCache: true, seed: SEED, fetch: fantrax(() => settled, () => network++) });
    const { getWeekScores, refreshLiveSeason } = await import('./live-season');
    // Captures are timed by this clock too. Week 1 ends at 22:59:59 UTC on October 19.
    t.mock.timers.enable({ apis: ['Date'], now: Date.parse('2026-10-19T22:00:00Z') });
    t.mock.method(console, 'warn', () => {});
    const refresh = async () => (await league.runAsRoute('/api/cron/fantrax', refreshLiveSeason)).result.changed;
    /** week 1's first score, and the Fantrax requests reading it makes */
    const read = async () => {
        const before = network;
        const score = (await getWeekScores(1))?.matchups[0].away.score;
        return { score, requests: network - before };
    };

    await refresh();
    await read();
    assert.deepEqual(await read(), { score: 10, requests: 0 }, 'the saved snapshot serves the week in play');

    // The week's last game finishes after the last capture before its end.
    settled = true;
    t.mock.timers.setTime(Date.parse('2026-10-19T23:30:00Z'));
    assert.deepEqual(await read(), { score: 20, requests: 1 });
    assert.deepEqual(await read(), { score: 20, requests: 0 }, 'then cached');

    assert.equal(await refresh(), true);
    assert.deepEqual(await read(), { score: 20, requests: 0 });
});

test('the first capture after a week ends publishes even with the same scores, and the next one does not', async t => {
    let network = 0;
    const league = await disposableLeague(t, { app: true, nextCache: true, seed: SEED, fetch: fantrax(() => true, () => network++) });
    const { getWeekScores, refreshLiveSeason } = await import('./live-season');
    t.mock.timers.enable({ apis: ['Date'], now: Date.parse('2026-10-19T22:00:00Z') });
    t.mock.method(console, 'warn', () => {});
    const refresh = async () => (await league.runAsRoute('/api/cron/fantrax', refreshLiveSeason)).result.changed;
    await refresh();
    await getWeekScores(1);
    t.mock.timers.setTime(Date.parse('2026-10-19T23:30:00Z'));
    assert.equal(await refresh(), true);
    const requests = network;
    assert.equal((await getWeekScores(1))?.matchups[0].away.score, 20);
    assert.equal(network, requests, 'the saved snapshot serves the finished week');
    t.mock.timers.setTime(Date.parse('2026-10-20T00:30:00Z'));
    assert.equal(await refresh(), false);
});

test('scores cached during a week are not shown once it has ended, with no saved snapshot', async t => {
    let settled = false;
    await disposableLeague(t, { app: true, nextCache: true, seed: SEED, fetch: fantrax(() => settled) });
    const { getWeekScores } = await import('./live-season');
    t.mock.timers.enable({ apis: ['Date'], now: Date.parse('2026-10-19T22:00:00Z') });
    t.mock.method(console, 'warn', () => {});
    assert.equal((await getWeekScores(1))?.matchups[0].away.score, 10);
    settled = true;
    t.mock.timers.setTime(Date.parse('2026-10-19T23:30:00Z'));
    assert.equal((await getWeekScores(1))?.matchups[0].away.score, 20);
});

// The Final (week 4) ended on November 4, so its correction window closed on the 11th: from then on 2027 is a frozen season.
const FROZEN = Date.parse('2026-11-20T02:00:00Z');

test('a scheduled refresh on a frozen season makes no Fantrax request and no query, until the next season is opened', async t => {
    let network = 0;
    const league = await disposableLeague(t, { app: true, nextCache: true, seed: SEED, fetch: fantrax(() => true, () => network++) });
    const { refreshLiveSeason, scheduledRefresh } = await import('./live-season');
    t.mock.method(Date, 'now', () => FROZEN);
    t.mock.method(console, 'warn', () => {});
    const scheduled = () => league.runAsRoute('/api/cron/fantrax', () => scheduledRefresh({ now: FROZEN }));
    await league.runAsRoute('/api/admin/fantrax', refreshLiveSeason);

    const requests = network;
    assert.deepEqual((await scheduled()).result, { outcome: 'frozen' });
    const queries = league.queries();
    const skipped = await scheduled();
    assert.deepEqual(skipped.result, { outcome: 'frozen' });
    assert.deepEqual(skipped.revalidatedTags, []);
    assert.equal(league.queries(), queries, 'a later scheduled run answers from cache');
    assert.equal(network, requests);

    // The next season opens: the importer maps its Fantrax league and clears the league cache.
    await league.client.exec(`insert into league.fantrax_teams values (2028, 'league28', 'a', 1), (2028, 'league28', 'b', 2);`);
    league.expire(LEAGUE_TAG);
    const opened = await scheduled();
    assert.equal(opened.result.outcome, 'published');
    assert.ok(network > requests, 'the next season is captured again');
});

test('an admin refresh on a frozen season still captures, and reports that nothing changed', async t => {
    let network = 0;
    const league = await disposableLeague(t, { app: true, nextCache: true, seed: SEED, fetch: fantrax(() => true, () => network++) });
    const { refreshLiveSeason, scheduledRefresh } = await import('./live-season');
    t.mock.method(Date, 'now', () => FROZEN);
    t.mock.method(console, 'warn', () => {});
    await league.runAsRoute('/api/admin/fantrax', refreshLiveSeason);
    assert.deepEqual((await league.runAsRoute('/api/cron/fantrax', () => scheduledRefresh({ now: FROZEN }))).result, { outcome: 'frozen' });

    const requests = network;
    const manual = await league.runAsRoute('/api/admin/fantrax', refreshLiveSeason);
    assert.ok(network > requests);
    assert.equal(manual.result.changed, false);
    assert.deepEqual(manual.revalidatedTags, []);
});

test("a frozen season's saved snapshot is read however old it is; an in-season one falls back after a day", async t => {
    let network = 0;
    let now = Date.parse('2026-10-18T22:00:00Z');
    const league = await disposableLeague(t, { app: true, nextCache: true, seed: SEED, fetch: fantrax(() => true, () => network++) });
    const { getLiveSeason, refreshLiveSeason } = await import('./live-season');
    // Captures are timed by this clock too, so a snapshot's age is the test's.
    t.mock.timers.enable({ apis: ['Date'], now });
    const setNow = (time: number) => t.mock.timers.setTime(now = time);
    t.mock.method(console, 'warn', () => {});
    /** the Fantrax requests a read of the live season makes */
    const read = async () => {
        const before = network;
        assert.equal((await getLiveSeason({ now })).status, 'available');
        return network - before;
    };

    await league.runAsRoute('/api/cron/fantrax', refreshLiveSeason);
    await read();
    assert.equal(await read(), 0, 'a read within the day is served by the saved snapshot');
    setNow(now + 2 * 86400_000);
    assert.ok(await read() > 0, 'an in-season saved snapshot a day old falls back to Fantrax');

    setNow(FROZEN);
    await league.runAsRoute('/api/cron/fantrax', refreshLiveSeason);
    await read();
    setNow(now + 30 * 86400_000);
    assert.equal(await read(), 0, "a frozen season's saved snapshot never goes stale");
});

test('while the public API refuses requests, only a caller that allows a stale season reads the saved snapshot, and nothing is saved', async t => {
    let refused = new Set<string>();
    let settled = false;
    const league = await disposableLeague(t, { app: true, nextCache: true, seed: SEED, fetch: fantrax(() => settled, () => {}, {
        rosters: { a: { rosterItems: [{ id: 'p', position: 'C', status: 'ACTIVE' }] } },
        refuses: ({ endpoint, method }) => refused.has(method ? `website ${method}` : endpoint),
    }) });
    const captured = Date.parse('2026-10-18T22:00:00Z');
    const { getLiveSeason, getWeekScores, refreshLiveSeason } = await import('./live-season');
    t.mock.timers.enable({ apis: ['Date'], now: captured });
    t.mock.method(console, 'warn', () => {});
    const errors: string[] = [];
    t.mock.method(console, 'error', (...args: unknown[]) => { errors.push(args.map(String).join(' ')); });
    await league.runAsRoute('/api/cron/fantrax', refreshLiveSeason);
    const storedRows = async () => (await league.client.query('select * from league.fantrax_snapshots')).rows;
    const stored = await storedRows();

    // Two days on: week 1, captured partway through, has ended, and the public API wants a key.
    const publicApi = ['getLeagueInfo', 'getTeamRosters', 'getStandings', 'getMatchupScores', 'getPlayerIds'];
    refused = new Set(publicApi);
    settled = true;
    const now = captured + 2 * 86400_000;
    t.mock.timers.setTime(now);
    league.expireByKey('fantrax-player-directory');
    const stale = async () => {
        const result = await getLiveSeason({ now, allowStale: true });
        assert.equal(result.status, 'available');
        return (result as { value: LiveSeason }).value;
    };
    assert.equal((await getLiveSeason({ now })).status, 'unavailable');
    assert.match(errors.join('\n'), /Fantrax get\w+: This API requires an API key/, 'the log names the cause');
    await assert.rejects(getWeekScores(1), /requires an API key/);

    const live = await stale();
    assert.deepEqual([live.stale, live.fetchedAt], [{ capturedAt: new Date(captured).toISOString() }, new Date(now).toISOString()]);
    assert.deepEqual(live.standings.rows.map(row => [row.team.id, row.rank, row.record, row.points]), [['a', 1, '1-0-0', 1020.5], ['b', 2, '0-1-0', 5]]);
    assert.deepEqual(live.teams[0].players.map(player => [player.name, player.position, player.nhlTeam]), [['Player', 'C', 'FA']], 'named by the website');
    assert.equal(live.leaders.status === 'available' && live.leaders.value.fetchedAt, new Date(now).toISOString(), 'not the snapshot\'s');
    assert.equal(live.rosterStats.status === 'available' && live.rosterStats.value.fetchedAt, new Date(now).toISOString(), 'not the snapshot\'s');
    await assert.rejects(getWeekScores(1, { allowStale: true }), /requires an API key/, 'week 1\'s saved scores are partial');
    assert.deepEqual(await storedRows(), stored);

    // The website's reads are kept for a day, and a published refresh clears them with the rest of the live season.
    refused = new Set([...publicApi, 'website getStandings', 'website getPlayerStats']);
    assert.equal((await stale()).standings.rows[0].record, '1-0-0');
    const website = [...league.cacheEntries()].filter(([key]) => /fantrax-website-(standings|players)/.test(key));
    assert.deepEqual(website.map(([, entry]) => [entry.revalidate, entry.tags.includes(FANTRAX_CURRENT_TAG)]), [[86400, true], [86400, true]]);

    // With a key, Fantrax answers again: the next read is live before any refresh, and a refresh keeps it so.
    refused = new Set();
    assert.equal((await stale()).stale, null);
    assert.equal((await getWeekScores(1, { allowStale: true }))?.matchups[0].away.score, 20);
    await league.runAsRoute('/api/cron/fantrax', refreshLiveSeason);
    assert.deepEqual([(await stale()).stale, (await getLiveSeason({ now })).status], [null, 'available']);
});
