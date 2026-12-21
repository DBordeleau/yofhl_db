import { test } from 'node:test';
import assert from 'node:assert/strict';
import { inspect } from 'node:util';
import { seasonDates } from '@/lib/award-vote/season-dates';
import { createFantraxClient, directoryPlayer, readCore } from './fantrax-client';
import { KEY_REQUIRED, recorded, serving, servingPage, setApiKey, type FantraxRequest } from './testing/fake-fantrax';

// A recorded response body, as parsed JSON. Edits that reach into it name the part they change.
type RecordedBody = Record<string, unknown>;
type RecordedScores = { matchups: { away: { score: number | null }; home: { teamId: string } }[] };
// Recorded Fantrax responses (lib/fantrax/fixtures), served by endpoint. `edit` changes one response for a test.
function fantrax(edit: Record<string, (body: RecordedBody) => unknown> = {}) {
    return createFantraxClient(serving(({ endpoint, query, method, data: request }) => {
        let body;
        if (endpoint === 'req') {
            if (method === 'getStandings') {
                body = (edit.getStandingsTable ?? (value => value))(recorded('getStandingsTable'));
            } else {
                // The player stats table echoes the filter it was asked for.
                body = recorded('getPlayerStats');
                body.responses[0].data.displayedStatusOrTeam = request!.statusOrTeamFilter;
                body = (edit.getPlayerStats ?? (value => value))(body);
            }
        } else {
            // a past day's rosters are one recorded day (period 20), whichever day is asked for
            const name = endpoint === 'getMatchupScores' ? `getMatchupScores-${query.get('period')}`
                : endpoint === 'getTeamRosters' && query.has('period') ? 'getTeamRosters-20' : endpoint;
            body = (edit[endpoint] ?? (value => value))(recorded(name));
        }
        return body;
    }));
}
const LEAGUE = 'league27';
// Between weeks 2 and 3: week 1 is past its correction window and week 3 hasn't started.
const NOW = Date.parse('2026-10-26T12:00:00Z');

test('league info comes out in season years, with weeks in order and unseeded playoff slots left out', async () => {
    const client = fantrax();
    const core = readCore(await client.league(LEAGUE), await client.playerDirectory());
    assert.equal(core.seasonYear, 2027, 'Fantrax names the 2026–27 season by its start year');
    assert.deepEqual(core.weeks.map(week => [week.number, week.startDate]), [
        [1, '2026-10-07T17:00:00.000Z'], [2, '2026-10-19T17:00:00.000Z'], [3, '2026-10-26T17:00:00.000Z'],
    ]);
    assert.deepEqual(core.lineupPeriod, { number: 15, startDate: '2026-10-21T04:00:00.000Z', endDate: '2026-10-22T03:59:59.000Z' });
    assert.deepEqual(core.schedule.map(round => [round.week, round.matchups.length]), [[1, 2], [2, 2], [3, 0]]);
    assert.deepEqual(core.standings[0], { teamId: 'bbbb2222live0002', rank: 1, record: '2-0-0', points: 612.5 });
    assert.deepEqual(core.playoffs, { numPlayoffTeams: 4, lastRegularSeasonPeriod: 22, firstPlayoffPeriod: 23 });
    assert.equal(core.players['03kl0'].name, 'McDavid, Connor');
});

test('does not present unassigned Fantrax playoff slots as games or team byes', async () => {
    const placeholders = Array.from({ length: 6 }, () => ({ away: { TBD: true }, home: { TBD: true } }));
    const partial = { away: { id: 'team-a', name: 'Team A' }, home: { TBD: true } };
    const schedule = async (matchupList: unknown[]) => {
        const client = fantrax({ getLeagueInfo: body => ({ ...body, matchups: [{ period: 3, matchupList }] }) });
        return readCore(await client.league(LEAGUE), {}).schedule[0].matchups;
    };
    assert.deepEqual(await schedule(placeholders), []);
    assert.deepEqual(await schedule([...placeholders, partial]), [partial]);
});

test('an unseeded first playoff round gives its seeding, and its seed and bye placeholders are not matchups', async () => {
    // Recorded from the live league on 2026-11-14: regular season through week 21, byes for seeds 1 and 2, and a
    // two-week Final in week 24.
    const client = fantrax({ getLeagueInfo: () => recorded('getLeagueInfo-playoffs') });
    const core = readCore(await client.league(LEAGUE), {});
    assert.deepEqual([core.playoffs.firstPlayoffPeriod, core.playoffs.lastRegularSeasonPeriod, core.playoffs.numPlayoffTeams], [22, 21, 6]);
    assert.deepEqual(core.playoffs.seeding, [{ away: null, home: 1 }, { away: 5, home: 4 }, { away: null, home: 2 }, { away: 6, home: 3 }]);
    assert.deepEqual(core.schedule.filter(round => round.week >= 21).map(round => [round.week, round.matchups.length]), [[21, 5], [22, 0], [23, 0], [24, 0]]);
    assert.deepEqual([core.weeks.at(-1)!.number, core.weeks.at(-1)!.startDate, core.weeks.at(-1)!.endDate],
        [24, '2027-03-22T23:00:00.000Z', '2027-04-05T15:59:58.000Z']);
});

test('a seeded first playoff round gives no seeding', async () => {
    const client = fantrax({ getLeagueInfo: () => {
        const body = recorded('getLeagueInfo-playoffs');
        body.matchups.find((round: { period: number }) => round.period === 22).matchupList = [
            { away: { bye: true }, home: { id: '6pfjiq07mutybt24', name: 'Paddyville Lucifers' } },
            { away: { id: 'a9lp9hbcmutybt24', name: 'Hooterville Honkers' }, home: { id: '7jmn4yymmutybt24', name: 'Varrock Dark Wizards' } },
        ];
        return body;
    } });
    const core = readCore(await client.league(LEAGUE), {});
    assert.equal(core.playoffs.seeding, undefined);
    assert.equal(core.schedule.find(round => round.week === 22)!.matchups.length, 2);
});

test('an incomplete league snapshot is rejected', async () => {
    const incomplete: Record<string, (body: RecordedBody) => unknown>[] = [
        { getLeagueInfo: body => ({ ...body, teamInfo: undefined }) },
        { getLeagueInfo: body => ({ ...body, scoringPeriods: [] }) },
        { getTeamRosters: body => ({ ...body, rosters: undefined }) },
        { getStandings: () => ({}) },
    ];
    for (const edit of incomplete) await assert.rejects(fantrax(edit).league(LEAGUE), /incomplete league snapshot/);
});

test("an answer that is Fantrax's error rejects with the endpoint and Fantrax's own message", async () => {
    const refused = fantrax({ getLeagueInfo: () => KEY_REQUIRED, getPlayerIds: () => ({ error: 'sport not found' }) });
    await assert.rejects(refused.league(LEAGUE), { message: 'Fantrax getLeagueInfo: This API requires an API key. Request one at https://www.fantrax.com/developer' });
    await assert.rejects(refused.playerDirectory(), { message: 'Fantrax getPlayerIds: sport not found' });
});

test('every public API request carries the API key and a User-Agent, and the website API never gets the key', async t => {
    const requests: FantraxRequest[] = [];
    const client = createFantraxClient(serving(request => {
        requests.push(request);
        // The answers don't matter here, only the requests, so each read is left to reject.
        return {};
    }));
    const readEverything = async () => {
        requests.length = 0;
        await Promise.allSettled([client.league(LEAGUE), client.leagueInfo(LEAGUE), client.dayRosters(LEAGUE, 20), client.playerDirectory(),
            client.weekScores(LEAGUE, 2), client.standingsTable(LEAGUE), client.playerTable(LEAGUE, 2027), client.skaterTable(LEAGUE, 2027), client.scoringSeason(LEAGUE, 2027)]);
        const website = requests.filter(request => request.endpoint === 'req');
        return { website, publicApi: requests.filter(request => request.endpoint !== 'req') };
    };

    setApiKey(t, ' secret-key\n');
    const keyed = await readEverything();
    assert.deepEqual([keyed.publicApi.length, keyed.website.length], [7, 4]);
    for (const request of keyed.publicApi) {
        assert.equal(request.query.get('apiKey'), 'secret-key', request.endpoint);
        assert.equal(new Headers(request.init?.headers).get('user-agent'), 'fantasy-league-site/1.0', request.endpoint);
    }
    for (const request of keyed.website) assert.ok(!JSON.stringify([...request.query, request.init]).includes('secret-key'), 'the website API is not sent the key');

    for (const unset of [undefined, '', '  ']) {
        setApiKey(t, unset);
        const { publicApi } = await readEverything();
        assert.ok(publicApi.length === 7 && publicApi.every(request => !request.query.has('apiKey')), `no key when it is ${JSON.stringify(unset)}`);
    }
});

test('the API key never appears in a failure', async t => {
    setApiKey(t, 'secret-key');
    const answers: unknown[] = [{ error: { message: 'Unknown API key secret-key' } }, {}, new Response('no', { status: 500 }), new Response('<html>')];
    for (const answer of answers) {
        const client = createFantraxClient(serving(() => answer instanceof Response ? answer.clone() : answer));
        for (const read of [() => client.league(LEAGUE), () => client.playerDirectory(), () => client.weekScores(LEAGUE, 2)]) {
            await assert.rejects(read, (error: Error) => !inspect(error).includes('secret-key'));
        }
    }
});

test('invalid matchup scores are rejected', async () => {
    const invalid: ((body: RecordedBody) => unknown)[] = [
        body => ({ ...body, period: 1 }),
        body => ({ ...body, matchups: [] }),
        body => { (body as unknown as RecordedScores).matchups[0].away.score = null; return body; },
        body => { (body as unknown as RecordedScores).matchups[1].home.teamId = ''; return body; },
    ];
    for (const edit of invalid) await assert.rejects(fantrax({ getMatchupScores: edit }).weekScores(LEAGUE, 2), /invalid matchup scores/);
    assert.equal((await fantrax().weekScores(LEAGUE, 2)).matchups[1].away.score, 120);
});

test("league info alone gives the season year, its weeks and its daily roster periods in order, and its first playoff week", async () => {
    const info = await fantrax().leagueInfo(LEAGUE);
    assert.equal(info.seasonYear, 2027);
    assert.deepEqual(info.weeks.map(week => week.number), [1, 2, 3]);
    assert.equal(info.firstPlayoffWeek, 23);
    assert.deepEqual(info.rosterPeriods, [
        { number: 14, startDate: '2026-10-20T04:00:00.000Z', endDate: '2026-10-21T03:59:59.000Z' },
        { number: 15, startDate: '2026-10-21T04:00:00.000Z', endDate: '2026-10-22T03:59:59.000Z' },
    ]);
});

// The 2025–26 league's info, recorded signed out on 2026-11-15 and trimmed to its season, periods and playoffs: 51
// half-week scoring periods, the playoffs from period 49, and 188 daily roster periods, each starting at its day's
// first lock.
test("a past season's league info gives the award vote its regular season, playoff rounds and Final", async () => {
    const info = await fantrax({ getLeagueInfo: () => recorded('getLeagueInfo-2026') }).leagueInfo('gl4i2lrcmfblkbwq');
    assert.equal(info.seasonYear, 2026);
    assert.equal(info.firstPlayoffWeek, 49);
    assert.deepEqual(seasonDates({ ...info, firstPlayoffWeek: info.firstPlayoffWeek! }), {
        regularSeason: { startDate: '2025-10-07', endDate: '2026-03-22' },
        playoffRounds: { startDate: '2026-03-23', endDate: '2026-04-12' },
        final: { startDate: '2026-04-06', endDate: '2026-04-12' },
        finalRosterPeriods: [182, 183, 184, 185, 186, 187, 188],
    });
});

// A past day's rosters (recorded from the live league on 2026-11-14, roster period 20, trimmed to two teams).
test("a past day's rosters give each team's players with the slot each was in that day", async () => {
    const rosters = await fantrax().dayRosters('rf5o9cu2mutybszr', 20);
    assert.deepEqual(rosters['4num7i90mutybt24'], [
        { id: '059e0', status: 'ACTIVE' }, { id: '02azf', status: 'RESERVE' },
        { id: '05lu8', status: 'INJURED_RESERVE' }, { id: '06hcq', status: 'MINORS' },
    ]);
    assert.deepEqual(Object.keys(rosters), ['4num7i90mutybt24', '1cbgg930mutybt24']);
});

test("a past day's rosters are rejected unless they are that day's, with every player's id and slot", async () => {
    type RecordedRosters = { rosters: Record<string, { rosterItems: Record<string, unknown>[] }> };
    const item = (body: RecordedBody) => (body as unknown as RecordedRosters).rosters['4num7i90mutybt24'].rosterItems[0];
    const invalid: ((body: RecordedBody) => unknown)[] = [
        // Fantrax answers a day outside the season with the nearest one
        body => ({ ...body, period: 175 }),
        body => { (body as unknown as RecordedRosters).rosters['4num7i90mutybt24'].rosterItems = undefined as never; return body; },
        body => { item(body).id = ''; return body; },
        body => { item(body).status = 'TAXI'; return body; },
    ];
    for (const edit of invalid) await assert.rejects(fantrax({ getTeamRosters: edit }).dayRosters(LEAGUE, 20), /invalid rosters for roster period 20/);
});

test('an invalid player directory is rejected', async () => {
    for (const edit of [() => ({}), (body: RecordedBody) => ({ ...body, '05zz1': { position: 'D' } })]) {
        await assert.rejects(fantrax({ getPlayerIds: edit }).playerDirectory(), /invalid player directory/);
    }
});

test('a capture is rejected unless its scores cover every scheduled matchup', async () => {
    const missing = fantrax({ getMatchupScores: body => { (body as unknown as RecordedScores).matchups.pop(); return body; } });
    await assert.rejects(missing.capture(LEAGUE, { now: NOW }), /incomplete scheduled matchup scores/);
    const data = await fantrax().capture(LEAGUE, { now: NOW });
    assert.equal(data.source.info.seasonYear, 2027);
    assert.deepEqual(Object.keys(data.scores), ['2'], 'only weeks started and still open to corrections');
    assert.deepEqual(data.leaders.players.map(player => player.name), ['Connor McDavid', 'Igor Shesterkin']);
    assert.ok(data.leaders.players.every(player => !('archiveId' in player)), 'archive membership is worked out on read, never saved');
    assert.equal(data.rosterStats.players['04ab9'].points, 30.5);
});

// Scoring leaders and roster stats: one page of Fantrax's website player stats table in the league's scoring, every
// NHL player's or every rostered player's.
const season = { code: 'SEASON_current_YEAR_TO_DATE', name: '2026-27 Reg Season - YTD', timeframeTypeCode: 'YEAR_TO_DATE' };
const scoringTable = () => ({
    displayedStatusOrTeam: 'ALL', displayedPosOrGroup: 'ALL', displayedSortType: 'SCORE', displayedSortReversed: false,
    displayedView: 'STATS', displayedScoringCategoryType: '5',
    displayedSeasonOrProjection: season, seasonOrProjections: [season],
    paginatedResultSet: { pageNumber: 1, totalNumResults: 2 },
    tableHeader: { cells: [{ key: 'status' }, { key: 'fptsPerGame' }, { key: 'fpts' }] },
    statsTable: [
        { scorer: { scorerId: 'skater', name: 'Scoring Skater', posShortNames: 'C,LW' }, cells: [{ content: 'Reapers', teamId: 'team-a' }, { content: '13.9' }, { content: '69.5' }] },
        { scorer: { scorerId: 'goalie', name: 'Scoring Goalie', posShortNames: 'G' }, cells: [{ content: 'FA' }, { content: '6.4' }, { content: '32' }] },
    ],
});
const rosterTable = () => ({
    ...scoringTable(), displayedStatusOrTeam: 'ALL_TAKEN',
    tableHeader: { cells: [{ key: 'fptsPerGame' }, { key: 'fpts' }] },
    statsTable: [
        { scorer: { scorerId: 'skater' }, cells: [{ content: '13.9' }, { content: '1,234.5' }] },
        { scorer: { scorerId: 'goalie' }, cells: [{ content: '-2.5' }, { content: '-5' }] },
    ],
});
const response = (data: unknown) => ({ responses: [{ data }] });
/** the client, with Fantrax answering each player stats request with what `answer` gives for its data */
const answering = (answer: (request: Record<string, unknown>, init?: RequestInit) => unknown) =>
    createFantraxClient(serving(({ data, init }) => answer(data!, init)));

test('a verified selector skips projection discovery for leaders and rosters', async () => {
    const calls: Record<string, unknown>[] = [];
    const client = answering(input => {
        calls.push(input);
        return response(input.statusOrTeamFilter === 'ALL_TAKEN' ? rosterTable() : scoringTable());
    });
    const code = await client.scoringSeason('league', 2027);
    await client.scoringLeaders('league', 2027, code);
    await client.rosterStats('league', 2027, code);
    assert.equal(calls.length, 3);
    assert.equal(calls[1].seasonOrProjection, season.code);
    assert.equal(calls[2].seasonOrProjection, season.code);
});

test('a stale selector is recovered using verified current-season metadata', async () => {
    let calls = 0;
    const client = answering(input => {
        calls++;
        return response(input.seasonOrProjection === season.code ? scoringTable() : { ...scoringTable(), displayedSeasonOrProjection: { ...season, name: 'Projected - Season' } });
    });
    assert.equal((await client.scoringLeaders('league', 2027, 'obsolete')).players.length, 2);
    assert.equal(calls, 2);
});

test('loads current league-scored skaters and goalies directly from Fantrax without archive imports', async () => {
    const client = answering((request, init) => {
        assert.equal(request.positionOrGroup, 'ALL');
        assert.equal(request.sortType, 'SCORE');
        assert.equal(request.maxResultsPerPage, '10');
        assert.equal(init!.cache, 'no-store');
        return response(scoringTable());
    });
    assert.deepEqual((await client.scoringLeaders('league', 2027, season.code)).players, [
        { id: 'skater', name: 'Scoring Skater', position: 'C,LW', points: 69.5, perGame: 13.9, teamId: 'team-a', team: 'Reapers' },
        { id: 'goalie', name: 'Scoring Goalie', position: 'G', points: 32, perGame: 6.4, teamId: null, team: 'FA' },
    ]);
});

test('explicitly selects the current regular season when Fantrax defaults to projections', async () => {
    const calls: Record<string, unknown>[] = [];
    const client = answering(input => {
        calls.push(input);
        return response(calls.length === 1 ? { ...scoringTable(), displayedSeasonOrProjection: { ...season, name: 'Projected - Season' } } : scoringTable());
    });
    assert.equal(await client.scoringSeason('league', 2027), season.code);
    assert.equal(calls[1].seasonOrProjection, season.code);
});

test('returns all ten leaders from a season with more players', async () => {
    const data = scoringTable();
    data.paginatedResultSet.totalNumResults = 100;
    data.statsTable = Array.from({ length: 10 }, (_, index) => ({
        scorer: { scorerId: `player-${index}`, name: `Player ${index}`, posShortNames: 'C' },
        cells: [{ content: 'FA' }, { content: '10' }, { content: String(100 - index) }],
    }));
    const { players: leaders } = await answering(() => response(data)).scoringLeaders('league', 2027, season.code);
    assert.equal(leaders.length, 10);
    assert.equal(leaders[9].id, 'player-9');
    assert.equal(leaders[9].points, 91);
});

test('handles reordered columns and excludes unplayed or non-positive totals', async () => {
    const data = scoringTable();
    data.tableHeader.cells.reverse();
    data.statsTable.forEach(row => row.cells.reverse());
    data.statsTable[0].cells[0].content = '1,234.5';
    data.statsTable[1].cells[0].content = '—';
    const client = answering(() => response(data));
    assert.deepEqual((await client.scoringLeaders('league', 2027, season.code)).players.map(player => player.points), [1234.5]);
    assert.equal((await client.scoringLeaders('league', 2027, season.code)).players[0].perGame, 13.9);
    data.statsTable[0].cells[0].content = '0';
    assert.deepEqual((await client.scoringLeaders('league', 2027, season.code)).players, []);
});

test('preserves zero and missing per-game averages and rejects invalid or absent averages', async () => {
    const data = scoringTable();
    const client = answering(() => response(data));
    data.statsTable[0].cells[1].content = '0';
    data.statsTable[1].cells[1].content = '—';
    assert.deepEqual((await client.scoringLeaders('league', 2027, season.code)).players.map(player => player.perGame), [0, null]);
    data.statsTable[0].cells[1].content = 'broken';
    await assert.rejects(client.scoringLeaders('league', 2027, season.code), /Fantrax scoring stat is invalid/);
    delete (data.statsTable[0].cells[1] as { content?: string }).content;
    await assert.rejects(client.scoringLeaders('league', 2027, season.code), /Fantrax scoring stat is missing/);
    data.tableHeader.cells[1].key = 'unexpected';
    await assert.rejects(client.scoringLeaders('league', 2027, season.code), /Fantrax scoring columns are missing/);
});

test('rejects wrong seasons, sorting, incomplete tables, duplicate players, and invalid scores', async () => {
    let data: unknown;
    const client = answering(() => response(data));
    const base = scoringTable();
    for (data of [
        { ...base, displayedSeasonOrProjection: { ...season, name: '2025-26 Reg Season - YTD' }, seasonOrProjections: [] },
        { ...base, displayedSeasonOrProjection: { ...season, name: '2025-26 Reg Season - YTD' } },
        { ...base, displayedSeasonOrProjection: { ...season, timeframeTypeCode: 'BY_PERIOD' } },
        { ...base, displayedSeasonOrProjection: { ...season, code: 'PROJECTION_current_YEAR_TO_DATE' } },
        { ...base, displayedScoringCategoryType: '1' },
        { ...base, displayedSortType: 'FPTS_PER_GAME' },
        { ...base, displayedSortReversed: true },
        { ...base, statsTable: [] },
        { ...base, statsTable: [], paginatedResultSet: { pageNumber: 1, totalNumResults: -1 } },
        { ...base, tableHeader: { cells: [{ key: 'fpts' }] } },
        { ...base, statsTable: [base.statsTable[0], base.statsTable[0]] },
        { ...base, statsTable: [{ ...base.statsTable[0], cells: [{ content: 'FA' }, { content: '10' }, { content: 'broken' }] }, base.statsTable[1]] },
    ]) await assert.rejects(client.scoringLeaders('league', 2027, season.code), /Fantrax/);
});

test('reports upstream failures instead of treating them as no scoring yet', async () => {
    await assert.rejects(answering(() => new Response('', { status: 503 })).scoringLeaders('league', 2027, season.code), /503/);
});

test('loads roster totals and per-game stats by column key, including negative scores', async () => {
    const client = answering(request => {
        assert.equal(request.statusOrTeamFilter, 'ALL_TAKEN');
        assert.equal(request.positionOrGroup, 'ALL');
        assert.equal(request.maxResultsPerPage, '1000');
        return response(rosterTable());
    });
    assert.deepEqual((await client.rosterStats('league', 2027, season.code)).players, {
        skater: { points: 1234.5, perGame: 13.9 }, goalie: { points: -5, perGame: -2.5 },
    });
});

test('preserves real zeros and distinguishes missing roster stats', async () => {
    const data = rosterTable();
    data.statsTable[0].cells = [{ content: '0' }, { content: '0' }];
    data.statsTable[1].cells = [{ content: '—' }, { content: 'N/A' }];
    assert.deepEqual((await answering(() => response(data)).rosterStats('league', 2027, season.code)).players, {
        skater: { points: 0, perGame: 0 }, goalie: { points: null, perGame: null },
    });
});

test('rejects wrong roster filters, seasons, incomplete pages, duplicates and invalid stats', async () => {
    let data: unknown;
    const client = answering(() => response(data));
    const base = rosterTable();
    for (data of [
        { ...base, displayedStatusOrTeam: 'ALL' },
        { ...base, displayedSeasonOrProjection: { ...season, name: '2025-26 Reg Season - YTD' }, seasonOrProjections: [] },
        { ...base, tableHeader: { cells: [{ key: 'fpts' }] } },
        { ...base, statsTable: [base.statsTable[0]] },
        { ...base, paginatedResultSet: { pageNumber: 1, totalNumResults: 1001 }, statsTable: Array(1000).fill(base.statsTable[0]) },
        { ...base, statsTable: [base.statsTable[0], base.statsTable[0]] },
        { ...base, statsTable: [{ ...base.statsTable[0], cells: [{ content: 'broken' }, { content: '10' }] }, base.statsTable[1]] },
        { ...base, statsTable: [{ ...base.statsTable[0], cells: [] }, base.statsTable[1]] },
    ]) await assert.rejects(client.rosterStats('league', 2027, season.code), /Fantrax/);
});

test('keeps roster stats failures distinct from a league with no rostered players', async () => {
    assert.deepEqual((await answering(() => response({ ...rosterTable(), statsTable: [], paginatedResultSet: { pageNumber: 1, totalNumResults: 0 } }))
        .rosterStats('league', 2027, season.code)).players, {});
    await assert.rejects(answering(() => new Response('', { status: 503 })).rosterStats('league', 2027, season.code), /503/);
});

// Fantrax's website standings table, the one the Team Stats CSV comes from (recorded from the live league on
// 2026-11-14, after week 4).
type RecordedTable = { responses: { data: { displayedSelections: Record<string, unknown>; tableList: { caption: string; rows: { cells: { content: string }[]; fixedCells: { content?: string; teamId?: string }[] }[] }[] } }[] };
const standingsTable = (body: RecordedBody) => (body as unknown as RecordedTable).responses[0].data;

test('the standings table gives each team its rank, record and points for and against', async () => {
    const standings = await fantrax().standingsTable('rf5o9cu2mutybszr');
    assert.equal(standings.length, 10);
    assert.deepEqual(standings[0], { teamId: '7jmn4yymmutybt24', rank: 1, wins: 4, losses: 0, ties: 0, pointsFor: 1262.15, pointsAgainst: 929.9 });
    assert.deepEqual(standings[9], { teamId: '1cbgg930mutybt24', rank: 10, wins: 0, losses: 4, ties: 0, pointsFor: 664.75, pointsAgainst: 909.75 });
});

test('a standings table that is not the season-to-date table of every team is rejected', async () => {
    const invalid: ((body: RecordedBody) => unknown)[] = [
        () => ({ responses: [{ data: {} }] }),
        body => { standingsTable(body).displayedSelections.timeframeType = 'GO_BACK_DAYS'; return body; },
        body => { standingsTable(body).displayedSelections.view = 'SCHEDULE'; return body; },
        body => { standingsTable(body).tableList = standingsTable(body).tableList.slice(1); return body; },
        body => { standingsTable(body).tableList[0].rows.pop(); return body; },
        body => { standingsTable(body).tableList[0].rows[1].fixedCells[0].content = '1'; return body; },
        body => { standingsTable(body).tableList[0].rows[2].fixedCells[1].teamId = undefined; return body; },
        body => { standingsTable(body).tableList[0].rows[0].cells[0].content = 'four'; return body; },
        body => { standingsTable(body).tableList[0].rows[0].cells[7].content = ''; return body; },
    ];
    for (const edit of invalid) await assert.rejects(fantrax({ getStandingsTable: edit }).standingsTable('rf5o9cu2mutybszr'), /unexpected standings table/);
});

// Fantrax's website player stats table for the league's scoring, season to date (recorded from the live league on
// 2026-11-14 in pages of 1,000, trimmed): the first page from the top scorers through the first zeros, the last page's
// final rows ending in the one negative total, and the rostered players. Fantrax ignores sortReversed when signed out,
// so the table only sorts by fantasy points descending, with negative totals last. Every NHL player between them has
// no points.
type RecordedRow = { scorer: { scorerId: string; name: string }; cells: { content?: string; teamId?: string }[] };
type RecordedStats = { responses: { data: { displayedSortReversed: boolean; displayedStatusOrTeam: string; displayedSeasonOrProjection: { name: string };
    paginatedResultSet: { pageNumber: number; maxResultsPerPage: number; totalNumResults: number; totalNumPages: number }; statsTable: RecordedRow[] } }[] };
type TableEdits = { rows?: (rows: RecordedRow[]) => RecordedRow[]; page?: (body: RecordedStats, page: number) => unknown; taken?: (body: RecordedStats) => unknown };
const LIVE = 'rf5o9cu2mutybszr';
function playerTable(edit: TableEdits = {}) {
    const requests: Record<string, unknown>[] = [];
    const first = recorded('getPlayerStats-first') as RecordedStats;
    const last = recorded('getPlayerStats-last') as RecordedStats;
    const total = first.responses[0].data.paginatedResultSet.totalNumResults;
    const [top, tail] = [first.responses[0].data.statsTable, last.responses[0].data.statsTable];
    const nobody = top.at(-1)!;
    const filler = Array.from({ length: total - top.length - tail.length }, (_, index) =>
        ({ ...structuredClone(nobody), scorer: { ...nobody.scorer, scorerId: `zero${index}`, name: `Zero ${index}` } }));
    const rows = (edit.rows ?? (value => value))([...top, ...filler, ...tail]);
    const client = createFantraxClient(serving(({ data: request }) => {
        requests.push(request!);
        if (request!.statusOrTeamFilter === 'ALL_TAKEN') return (edit.taken ?? (value => value))(recorded('getPlayerStats-taken'));
        const page = Number(request!.pageNumber);
        const limit = Number(request!.maxResultsPerPage);
        const body = structuredClone(first);
        const data = body.responses[0].data;
        data.paginatedResultSet = { pageNumber: page, maxResultsPerPage: limit, totalNumResults: rows.length, totalNumPages: Math.ceil(rows.length / limit) };
        data.statsTable = rows.slice((page - 1) * limit, page * limit);
        return (edit.page ?? (value => value))(body, page);
    }));
    return { client, requests };
}

test("the player table gives every scorer, negative totals included, and every rostered player, without reading every NHL player's page", async () => {
    const { client, requests } = playerTable();
    const players = await client.playerTable(LIVE, 2027);
    assert.deepEqual(players.map(player => [player.name, player.points]), [
        ['Connor McDavid', 214.5], ['Evan Bouchard', 194.5], ['Cutter Gauthier', 145.5], ['Scott Wedgewood', 24.7], ['Ben McCartney', 0.25],
        ['James Reimer', -1.5],
        ['Aleksander Barkov', 1.75], ['Brock Faber', 0],
    ]);
    assert.deepEqual(players[0], { id: '02un4', name: 'Connor McDavid', positions: ['C'], nhlTeam: 'EDM', teamId: '7jmn4yymmutybt24', points: 214.5, perGame: 10.72 });
    assert.deepEqual(players[2].positions, ['LW', 'RW']);
    assert.equal(players[3].teamId, null, 'a player on waivers is a free agent');
    assert.deepEqual(players[5], { id: '0055l', name: 'James Reimer', positions: ['G'], nhlTeam: null, teamId: null, points: -1.5, perGame: -1.5 });
    assert.deepEqual(players[7], { id: '05ltj', name: 'Brock Faber', positions: ['D'], nhlTeam: 'MIN', teamId: 'ru2wvs6mmutybt24', points: 0, perGame: 0 });
    assert.equal(requests.length, 3, 'the first page, the last page and the rostered players');
});

test('scorers past the first page are read until the first zero', async () => {
    // 1,500 scorers: the first zero is on the second page
    const scorer = (index: number): RecordedRow => ({ scorer: { scorerId: `s${index}`, name: `Scorer ${index}`, posShortNames: 'C', teamShortName: 'EDM' } as RecordedRow['scorer'],
        cells: [{ content: '1' }, { content: 'FA' }, { content: '30' }, { content: '' }, { content: '25' }, { content: '0.5' }] });
    const { client } = playerTable({ rows: rows => [...rows.slice(0, 3), ...Array.from({ length: 1500 }, (_, index) => scorer(index)), ...rows.slice(3)] });
    const players = await client.playerTable(LIVE, 2027);
    assert.equal(players.filter(player => player.id.startsWith('s')).length, 1500);
    assert.ok(players.some(player => player.name === 'Ben McCartney'), "the second page's last scorer");
    assert.equal(players.find(player => player.points < 0)!.name, 'James Reimer');
});

test('a player table that is not the requested, complete, season-to-date table in fantasy points order is rejected', async () => {
    const invalid: [string, TableEdits, RegExp][] = [
        ['another filter', { page: body => { body.responses[0].data.displayedStatusOrTeam = 'ALL_AVAILABLE'; return body; } }, /unexpected player stats table/],
        ['reversed', { page: body => { body.responses[0].data.displayedSortReversed = true; return body; } }, /unexpected player stats table/],
        ['another page', { page: (body, page) => { body.responses[0].data.paginatedResultSet.pageNumber = page + 1; return body; } }, /unexpected player stats table/],
        ['a short page', { page: body => { body.responses[0].data.statsTable.pop(); return body; } }, /unexpected player stats table/],
        ['a total that moves between pages', { page: (body, page) => { if (page > 1) body.responses[0].data.paginatedResultSet.totalNumResults += 1; return body; } }, /unexpected player stats table/],
        ['out of order', { rows: rows => [rows[1], rows[0], ...rows.slice(2)] }, /out of fantasy points order/],
        ['an empty table', { rows: () => [] }, /unexpected player stats table/],
        ['another season', { page: body => { body.responses[0].data.displayedSeasonOrProjection.name = '2025-26 Reg Season - YTD'; return body; } }, /wrong scoring season/],
        ['a rostered player with no team', { taken: body => { delete body.responses[0].data.statsTable[0].cells[1].teamId; return body; } }, /player is invalid/],
        ['an invalid total', { rows: rows => { rows[0].cells[4].content = 'lots'; return rows; } }, /scoring stat is invalid/],
    ];
    for (const [what, edit, error] of invalid) await assert.rejects(playerTable(edit).client.playerTable(LIVE, 2027), error, what);
});

// Fantrax's skater and goalie tables (the record book's category export's and the games-played export's reads):
// built here, since the season sync reads them with the same calls and checks as the exports. `pageSize` rows a
// page, whatever page size is asked for.
type PositionPage = { responses: { data: ReturnType<typeof positionPage> }[] };
type PageEdit = (body: PositionPage, page: number) => unknown;
const SKATER_COLUMNS = ['GP', 'G', 'A', 'Pts', 'SOG', 'Hit', 'Blk'];
const GOALIE_COLUMNS = ['GP', 'W', 'OL+ShL', 'SV%', 'SHO'];
function positionPage(group: string, columns: string[], rows: [string, string[]][], page: number, pageSize: number) {
    return {
        displayedView: 'STATS', displayedPosOrGroup: group, displayedStatusOrTeam: 'ALL',
        displayedSeasonOrProjection: { name: '2026-27 Reg Season - YTD', code: 'SEASON_93t_YEAR_TO_DATE', timeframeTypeCode: 'YEAR_TO_DATE' },
        paginatedResultSet: { pageNumber: page, totalNumResults: rows.length, totalNumPages: Math.ceil(rows.length / pageSize) },
        tableHeader: { cells: columns.map(shortName => ({ shortName })) },
        statsTable: rows.slice((page - 1) * pageSize, page * pageSize).map(([scorerId, cells]) => ({ scorer: { scorerId }, cells: cells.map(content => ({ content })) })),
    };
}
const SKATERS: [string, string[]][] = [
    ['02un4', ['20', '12', '25', '37', '70', '8', '5']],
    ['05ltj', ['20', '1', '9', '10', '41', '22', '38']],
    ['0abcd', ['0', '-', '-', '-', '-', '-', '-']], // no games played yet
];
const GOALIES: [string, string[]][] = [
    ['02nom', ['18', '11', '3', '.912', '2']],
    ['04hfl', ['3', '0', '2', '.861', '0']],
    ['0efgh', ['0', '0', '0', '.000', '0']], // no games played yet
];
function positionTable(group: string, columns: string[], rows: [string, string[]][], edit: PageEdit = body => body) {
    const requests: Record<string, unknown>[] = [];
    const client = createFantraxClient(serving(({ data: request }) => {
        requests.push(request!);
        const page = Number(request!.pageNumber);
        return edit({ responses: [{ data: positionPage(group, columns, rows, page, 2) }] }, page);
    }));
    return { client, requests };
}
const skaterTable = (edit?: PageEdit) => positionTable('HOCKEY_SKATING', SKATER_COLUMNS, SKATERS, edit);
const goalieTable = (edit?: PageEdit) => positionTable('HOCKEY_GOALIE', GOALIE_COLUMNS, GOALIES, edit);
const pagesAsked = (requests: Record<string, unknown>[]) =>
    requests.map(request => [request.positionOrGroup, request.statusOrTeamFilter, request.pageNumber, request.seasonOrProjection]);

test('the skater table gives every skater across its pages, with games played and skater categories for those who have played', async () => {
    const { client, requests } = skaterTable();
    assert.deepEqual(await client.skaterTable(LIVE, 2027), [
        { id: '02un4', gamesPlayed: 20, categories: { goals: 12, assists: 25, shots: 70, hits: 8, blocks: 5 } },
        { id: '05ltj', gamesPlayed: 20, categories: { goals: 1, assists: 9, shots: 41, hits: 22, blocks: 38 } },
        { id: '0abcd', gamesPlayed: 0, categories: null },
    ]);
    assert.deepEqual(pagesAsked(requests), [['HOCKEY_SKATING', 'ALL', '1', undefined], ['HOCKEY_SKATING', 'ALL', '2', 'SEASON_93t_YEAR_TO_DATE']],
        "the second page asks for the first page's season");
});

test('the goalie table gives every goalie across its pages, with games played', async () => {
    const { client, requests } = goalieTable();
    assert.deepEqual(await client.goalieTable(LIVE, 2027), [
        { id: '02nom', gamesPlayed: 18 },
        { id: '04hfl', gamesPlayed: 3 },
        { id: '0efgh', gamesPlayed: 0 },
    ]);
    assert.deepEqual(pagesAsked(requests), [['HOCKEY_GOALIE', 'ALL', '1', undefined], ['HOCKEY_GOALIE', 'ALL', '2', 'SEASON_93t_YEAR_TO_DATE']],
        "the second page asks for the first page's season");
});

/** what makes either table not the complete regular-season table of the season asked for; `other` is the other table's group */
const notTheTable = (other: string): [string, PageEdit, RegExp][] => [
    ['another season', body => { body.responses[0].data.displayedSeasonOrProjection.name = '2025-26 Reg Season - YTD'; return body; }, /Unexpected Fantrax stats page/],
    ['the other position group', body => { body.responses[0].data.displayedPosOrGroup = other; return body; }, /Unexpected Fantrax stats page/],
    ['no games played column', body => { body.responses[0].data.tableHeader.cells.shift(); return body; }, /Missing stat columns/],
    ['an invalid games played', body => { body.responses[0].data.statsTable[0].cells[0].content = '1.5'; return body; }, /Invalid games played/],
    ['a total that moves between pages', (body, page) => { if (page > 1) body.responses[0].data.paginatedResultSet.totalNumResults += 1; return body; }, /changed between pages/],
    ['a player on two pages', (body, page) => {
        if (page > 1) body.responses[0].data.statsTable[0].scorer.scorerId = other === 'HOCKEY_GOALIE' ? '02un4' : '02nom';
        return body;
    }, /more than once/],
    ['a short page', (body, page) => { if (page > 1) body.responses[0].data.statsTable = []; return body; }, /incomplete/],
    ['no response', () => ({ responses: [] }), /Unexpected Fantrax stats page/],
];

test('a skater table that is not the complete regular-season table of the season asked for is rejected', async () => {
    const invalid: [string, PageEdit, RegExp][] = [
        ...notTheTable('HOCKEY_GOALIE'),
        ['a missing category column', body => { body.responses[0].data.tableHeader.cells.pop(); return body; }, /Missing stat columns/],
        ['an invalid total', body => { body.responses[0].data.statsTable[0].cells[1].content = '1.5'; return body; }, /Invalid player category total/],
        ['a played skater with no total', body => { body.responses[0].data.statsTable[0].cells[1].content = '-'; return body; }, /Incomplete categories for 02un4/],
        ['another page', (body, page) => { body.responses[0].data.paginatedResultSet.pageNumber = page + 1; return body; }, /Unexpected Fantrax stats page/],
        ['a player twice on one page', body => {
            const [first, second] = body.responses[0].data.statsTable;
            second.scorer.scorerId = first.scorer.scorerId;
            return body;
        }, /duplicate player in stats page/],
    ];
    for (const [what, edit, error] of invalid) await assert.rejects(skaterTable(edit).client.skaterTable(LIVE, 2027), error, what);
});

test('a goalie table that is not the complete regular-season table of the season asked for is rejected', async () => {
    for (const [what, edit, error] of notTheTable('HOCKEY_SKATING')) await assert.rejects(goalieTable(edit).client.goalieTable(LIVE, 2027), error, what);
});

// Saved pages of Fantrax's 2025–26 goalie and skater tables, each cut to two players: Andrei Vasilevskiy and Sebastian
// Cossa, and Connor McDavid and Aleksander Barkov. Cossa and Barkov played no games. Games played is cell 8 of each.
const PAST = 'gl4i2lrcmfblkbwq';
const savedGoaliePage = () => recorded('getPlayerStats-goalie-table');
const savedSkaterPage = () => recorded('getPlayerStats-skater-table');

test("a saved goalie table page gives each goalie's games played", async () => {
    assert.deepEqual(await servingPage(savedGoaliePage()).goalieTable(PAST, 2026), [{ id: '02nom', gamesPlayed: 58 }, { id: '05o01', gamesPlayed: 0 }]);
});

test('a goalie row without a games played cell is rejected rather than read as none', async () => {
    const cutShort = savedGoaliePage(); cutShort.responses[0].data.statsTable[1].cells = cutShort.responses[0].data.statsTable[1].cells.slice(0, 8);
    const noContent = savedGoaliePage(); delete noContent.responses[0].data.statsTable[1].cells[8].content;
    await assert.rejects(servingPage(cutShort).goalieTable(PAST, 2026), /^Error: Missing games played for 05o01, 2025-26 Reg Season - YTD$/);
    await assert.rejects(servingPage(noContent).goalieTable(PAST, 2026), /^Error: Missing games played for 05o01, 2025-26 Reg Season - YTD$/);
});

test('an empty games played cell reads as no games played', async () => {
    const empty = savedGoaliePage(); empty.responses[0].data.statsTable[0].cells[8].content = '';
    assert.deepEqual(await servingPage(empty).goalieTable(PAST, 2026), [{ id: '02nom', gamesPlayed: 0 }, { id: '05o01', gamesPlayed: 0 }]);
});

test("a saved skater table page gives each skater's games played and skater categories", async () => {
    assert.deepEqual(await servingPage(savedSkaterPage()).skaterTable(PAST, 2026), [
        { id: '02un4', gamesPlayed: 82, categories: { goals: 48, assists: 90, shots: 306, hits: 40, blocks: 30 } },
        { id: '02un7', gamesPlayed: 0, categories: null },
    ]);
    await assert.rejects(servingPage(savedSkaterPage()).skaterTable(PAST, 2027), /Unexpected Fantrax stats page for 2026-27/, "another season's page");
});

test('a skater row cut short before its games played cell is rejected rather than read as none', async () => {
    const page = savedSkaterPage();
    page.responses[0].data.statsTable[1].cells = page.responses[0].data.statsTable[1].cells.slice(0, 8);
    await assert.rejects(servingPage(page).skaterTable(PAST, 2026), /^Error: Missing games played for 02un7, 2025-26 Reg Season - YTD$/);
});

test('directoryPlayer splits comma-separated positions and normalizes (N/A) NHL team sentinels', () => {
    assert.deepEqual(directoryPlayer({ name: 'McDavid, Connor', position: 'C', team: 'EDM' }), {
        name: 'Connor McDavid', positions: ['C'], nhlTeam: 'EDM',
    });
    assert.deepEqual(directoryPlayer({ name: 'Gauthier, Cutter', position: 'LW, RW', team: '(N/A)' }), {
        name: 'Cutter Gauthier', positions: ['LW', 'RW'], nhlTeam: null,
    });
    assert.deepEqual(directoryPlayer({ name: 'Prospect, Empty', position: ' , ', team: '' }), {
        name: 'Empty Prospect', positions: [], nhlTeam: null,
    });
    assert.deepEqual(directoryPlayer({ name: 'Unlisted', position: 'D' }), {
        name: 'Unlisted', positions: ['D'], nhlTeam: null,
    });
});
