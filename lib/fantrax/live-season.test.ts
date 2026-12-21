import { test, type TestContext } from 'node:test';
import assert from 'node:assert/strict';
import { createLiveSeason, type LiveSeason } from './assemble-live-season';
import { createMemorySource, type MemoryState } from './memory-source';
import type { SourceCore } from './live-season-source';

// A 26-week season of eight teams: weeks 1–23 are the regular season, 24–26 the three playoff rounds.
const DAY = 86400 * 1000;
const OPENING = Date.parse('2026-10-05T04:00:00.000Z');
const iso = (time: number) => new Date(time).toISOString();
const WEEKS = Array.from({ length: 26 }, (_, index) => ({
    number: index + 1, startDate: iso(OPENING + index * 7 * DAY), endDate: iso(OPENING + (index + 1) * 7 * DAY - 1000),
}));
/** `days` into a week */
const during = (week: number, days = 3) => OPENING + (week - 1) * 7 * DAY + days * DAY;
const TEAMS = ['fx1', 'fx2', 'fx3', 'fx4', 'fx5', 'fx6', 'fx7', 'fx8'];

function league(options: { played?: number } = {}): MemoryState {
    const played = options.played ?? 0;
    const core: SourceCore = {
        fetchedAt: '2026-10-07T00:00:00.000Z',
        seasonYear: 2027,
        teams: TEAMS.map((id, index) => ({ id, name: index === 7 ? 'Expansion Hopefuls Club' : `Fantrax Name ${index + 1}` })),
        weeks: WEEKS,
        lineupPeriod: { number: 3, startDate: WEEKS[0].startDate, endDate: WEEKS[0].endDate },
        schedule: WEEKS.filter(week => week.number <= 23).map(week => ({
            week: week.number, matchups: [[0, 1], [2, 3], [4, 5], [6, 7]].map(([away, home]) => ({ away: { id: TEAMS[away] }, home: { id: TEAMS[home] } })),
        })),
        standings: TEAMS.map((teamId, index) => ({ teamId, rank: index + 1, record: `${played}-0-0`, points: 1000 - index })),
        rosters: { fx1: [{ id: 'p1', position: 'C', status: 'ACTIVE' }, { id: 'p9', position: 'G', status: 'RESERVE' }] },
        players: { p1: { name: 'McDavid, Connor', position: 'C', team: 'EDM' }, p9: { name: 'Rookie, Goalie', position: 'G' } },
        // Fantrax's first round before it is seeded: byes for seeds 1 and 2, 5 at 4 and 6 at 3.
        playoffs: { numPlayoffTeams: 6, lastRegularSeasonPeriod: 23, firstPlayoffPeriod: 24,
            seeding: [{ away: null, home: 1 }, { away: 5, home: 4 }, { away: null, home: 2 }, { away: 6, home: 3 }] },
    };
    return {
        fantraxTeams: TEAMS.slice(0, 7).map((fantraxTeamId, index) => ({ seasonYear: 2027, fantraxLeagueId: 'league27', fantraxTeamId, franchiseId: index + 1 })),
        franchises: TEAMS.slice(0, 7).map((_, index) => ({ id: index + 1, name: `Franchise ${index + 1}`, abbreviation: `F${index + 1}`, logo: `/logos/f${index + 1}.png`, owner: `Owner ${index + 1}` })),
        archivedPlayerIds: ['p1', 'p2'],
        fantrax: {
            core,
            scores: Object.fromEntries(WEEKS.map(week => [week.number, { fetchedAt: core.fetchedAt, week: week.number, matchups: [
                { away: { teamId: 'fx1', score: 10 + week.number, gamesPlayed: 5 }, home: { teamId: 'fx2', score: 8, gamesPlayed: 5 } },
            ] }])),
            leaders: { fetchedAt: core.fetchedAt, players: [
                { id: 'p1', name: 'Connor McDavid', position: 'C', points: 50, perGame: 5, teamId: 'fx1', team: 'F1' },
                { id: 'p9', name: 'Free Agent', position: 'LW', points: 20, perGame: null, teamId: null, team: 'FA' },
            ] },
            rosterStats: { fetchedAt: core.fetchedAt, players: { p1: { points: 50, perGame: 5 } } },
        },
        saved: null,
        manualFinalWeeks: {},
        down: new Set(),
    };
}

const CAPTURED = iso(during(5));
/**
 * Week 6, with the public API down and a saved snapshot from the middle of week 5. Since that capture the website's
 * standings have counted week 5, fx1 has replaced p9 with p2, and fx2 has overtaken fx1.
 */
function staleLeague(): MemoryState {
    const state = league({ played: 4 });
    state.saved = structuredClone(state.fantrax);
    state.savedIsStale = true;
    state.saved.core.fetchedAt = CAPTURED;
    for (const scores of Object.values(state.saved.scores)) scores.fetchedAt = CAPTURED;
    state.saved.scores = { 4: state.saved.scores[4], 5: state.saved.scores[5] };
    state.saved.scores[5].matchups[0].away.score = 1;
    const { core, scores, leaders } = state.fantrax;
    core.fetchedAt = iso(during(6));
    for (const week of Object.values(scores)) week.fetchedAt = core.fetchedAt;
    leaders.players[0].points = 60;
    core.standings.forEach((standing, index) => Object.assign(standing, { record: '5-0-0', rank: [2, 1][index] ?? index + 1 }));
    core.rosters.fx1[1] = { id: 'p2', position: 'D', status: 'ACTIVE' };
    state.down.add('core');
    return state;
}

function setup(t: TestContext, state = league()) {
    const warnings: string[] = [];
    t.mock.method(console, 'warn', (...args: unknown[]) => { warnings.push(args.map(String).join(' ')); });
    t.mock.method(console, 'error', () => {});
    let now = during(5);
    const live = createLiveSeason(createMemorySource(state), { now: () => now });
    const season = async (options: { now?: number; fresh?: boolean; allowStale?: boolean } = {}) => {
        const result = await live.getLiveSeason({ ...options, now: options.now ?? now });
        assert.equal(result.status, 'available');
        return (result as { value: LiveSeason }).value;
    };
    return { state, live, season, warnings, setNow: (time: number) => { now = time; } };
}

const weekView = (season: LiveSeason, number: number) => {
    const week = season.weeks.find(item => item.number === number)!;
    return { name: week.name, fullName: week.fullName, stage: week.stage, phase: week.phase };
};

/** this season's shape: 24 weeks, Fantrax's playoffs from `firstPlayoffPeriod`, and a single two-week Final in week 24 */
function twentyFourWeeks(firstPlayoffPeriod = 22): MemoryState {
    const state = league();
    const weeks = WEEKS.slice(0, 24);
    weeks[23] = { ...weeks[23], endDate: iso(Date.parse(weeks[23].endDate) + 7 * DAY) };
    state.fantrax.core.weeks = weeks;
    state.fantrax.core.schedule = state.fantrax.core.schedule.filter(round => round.week < firstPlayoffPeriod);
    state.fantrax.core.playoffs = { numPlayoffTeams: 6, lastRegularSeasonPeriod: firstPlayoffPeriod - 1, firstPlayoffPeriod };
    return state;
}

test('the playoff rounds start at Fantrax\'s first playoff week, and a two-week Final is one round', async t => {
    const live = await setup(t, twentyFourWeeks()).season();
    assert.deepEqual(weekView(live, 21), { name: 'Week 21', fullName: 'Week 21', stage: 'regular', phase: 'upcoming' });
    assert.deepEqual(weekView(live, 22), { name: 'Quarterfinals', fullName: 'Jagr Cup Playoff Quarterfinals', stage: 'playoff', phase: 'upcoming' });
    assert.deepEqual(weekView(live, 23), { name: 'Semifinals', fullName: 'Jagr Cup Playoff Semifinals', stage: 'playoff', phase: 'upcoming' });
    assert.deepEqual(weekView(live, 24), { name: 'Final', fullName: 'Jagr Cup Playoff Final', stage: 'playoff', phase: 'upcoming' });
    assert.deepEqual(live.weeks.map(week => week.round), [...Array(21).fill(null), 1, 2, 3]);
    assert.deepEqual([live.playoffs.rounds[0]?.number, live.playoffs.fitsFormat], [22, true]);
    assert.deepEqual(live.playoffs.rounds.map(week => week.number), [22, 23, 24]);
    const final = await setup(t, twentyFourWeeks()).season({ now: during(24, 10) });
    assert.deepEqual([final.currentWeek.name, final.currentWeek.phase], ['Final', 'active'], 'the Final\'s second week is still the Final');
});

test('moving Fantrax\'s first playoff week moves the round names with it', async t => {
    const live = await setup(t).season();
    assert.deepEqual(live.weeks.slice(21).map(week => [week.name, week.stage]),
        [['Week 22', 'regular'], ['Week 23', 'regular'], ['Quarterfinals', 'playoff'], ['Semifinals', 'playoff'], ['Final', 'playoff']]);
    assert.deepEqual([live.playoffs.rounds[0]?.number, live.playoffs.fitsFormat], [24, true]);
    assert.equal(live.seasonYear, 2027);
});

test('a playoff schedule that isn\'t three rounds is shown as Fantrax has it and reported as not fitting', async t => {
    const four = await setup(t, twentyFourWeeks(21)).season();
    assert.deepEqual(four.weeks.slice(19).map(week => week.name), ['Week 20', 'Round 1', 'Quarterfinals', 'Semifinals', 'Final']);
    assert.deepEqual([four.playoffs.rounds[0]?.number, four.playoffs.fitsFormat, four.playoffs.rounds.length], [21, false, 4]);
    const two = await setup(t, twentyFourWeeks(23)).season();
    assert.deepEqual(two.weeks.slice(21).map(week => week.name), ['Week 22', 'Semifinals', 'Final']);
    assert.equal(two.playoffs.fitsFormat, false);
    const none = league();
    none.fantrax.core.playoffs = {};
    const unset = await setup(t, none).season();
    assert.ok(unset.weeks.every(week => week.stage === 'regular'), 'no playoff week without Fantrax\'s playoff settings');
    assert.deepEqual([unset.playoffs.fitsFormat, unset.playoffs.rounds], [false, []]);
});

test('the current week is week 1 before the season, the week in play during it and the Final after it', async t => {
    const { season } = setup(t);
    const before = await season({ now: OPENING - 10 * DAY });
    assert.deepEqual([before.currentWeek.name, before.currentWeek.phase], ['Week 1', 'upcoming']);
    assert.ok(before.weeks.every(week => week.phase === 'upcoming'));
    const during5 = await season({ now: during(5) });
    assert.deepEqual([during5.currentWeek.name, during5.currentWeek.phase], ['Week 5', 'active']);
    const after = await season({ now: Date.parse(WEEKS[25].endDate) + 30 * DAY });
    assert.deepEqual([after.currentWeek.name, after.currentWeek.phase], ['Final', 'final']);
    assert.ok(after.weeks.every(week => week.phase === 'final'));
});

test('a week turns final as soon as the standings count its results, through week 23 but never in the playoffs', async t => {
    // On the last day of week 5, every team's record already includes it.
    const early = setup(t, league({ played: 5 }));
    assert.equal(weekView(await early.season({ now: during(5, 6) }), 5).phase, 'final');
    assert.equal(weekView(await setup(t, league({ played: 4 })).season({ now: during(5, 6) }), 5).phase, 'active', 'results still to come');
    // The last regular-season week finalizes itself; with Fantrax's playoffs moved up to week 23, week 23 is a playoff round and no longer does.
    assert.equal(weekView(await setup(t, league({ played: 23 })).season({ now: during(23, 6) }), 23).phase, 'final');
    const moved = league({ played: 23 });
    moved.fantrax.core.playoffs = { numPlayoffTeams: 6, lastRegularSeasonPeriod: 22, firstPlayoffPeriod: 23 };
    const movedLive = await setup(t, moved).season({ now: during(23, 6) });
    assert.deepEqual([weekView(movedLive, 22).phase, weekView(movedLive, 23).name, weekView(movedLive, 23).phase], ['final', 'Round 1', 'active']);
    // Even if the standings counted a playoff week, the Quarterfinals stay live until they end.
    const playoffs = league({ played: 24 });
    playoffs.fantrax.core.schedule.push({ week: 24, matchups: [{ away: { id: 'fx3' }, home: { id: 'fx6' } }, { away: { id: 'fx4' }, home: { id: 'fx5' } }] });
    const quarterfinals = weekView(await setup(t, playoffs).season({ now: during(24, 6) }), 24);
    assert.deepEqual([quarterfinals.name, quarterfinals.phase], ['Quarterfinals', 'active']);
});

test('posted results finalize a week before its end date', async t => {
    assert.equal(weekView(await setup(t, league({ played: 1 })).season({ now: during(1, 2) }), 1).phase, 'final');
});

test('requires every scheduled result, handles ties, and counts actual matches rather than the week number', async t => {
    const now = during(2, 2);
    const phases = async (state: MemoryState) => {
        const live = await setup(t, state).season({ now });
        return [weekView(live, 1).phase, weekView(live, 2).phase];
    };
    assert.deepEqual(await phases(league({ played: 1 })), ['final', 'active']);
    const ties = league();
    ties.fantrax.core.standings.forEach(standing => { standing.record = '1-0-1'; });
    assert.deepEqual(await phases(ties), ['final', 'final']);
    const byes = league({ played: 1 });
    byes.fantrax.core.schedule[0].matchups = [{ away: { id: 'fx1' }, home: {} }];
    assert.deepEqual(await phases(byes), ['final', 'final'], 'byes do not count as a recorded matchup');
});

test('does not infer early Finals from incomplete standings, missing history, duplicate teams or playoff records', async t => {
    const now = during(1, 2);
    const weekOne = async (state: MemoryState) => weekView(await setup(t, state).season({ now }), 1).phase;
    for (const record of ['0-0-0', '', '1-0', '1-0-0x', '-1-1-0']) {
        const state = league({ played: 1 }); state.fantrax.core.standings[1].record = record;
        assert.equal(await weekOne(state), 'active', record);
    }
    const missing = league({ played: 1 }); missing.fantrax.core.teams.pop();
    assert.equal(await weekOne(missing), 'active');
    // Records that would count the repeated matchup twice still don't finalize the week.
    const duplicate = league({ played: 2 }); duplicate.fantrax.core.schedule[0].matchups.push(duplicate.fantrax.core.schedule[0].matchups[0]);
    assert.equal(await weekOne(duplicate), 'active');
    const history = league({ played: 2 }); history.fantrax.core.schedule.shift();
    assert.equal(weekView(await setup(t, history).season({ now: during(2, 2) }), 2).phase, 'active');
    const playoffs = league({ played: 24 });
    playoffs.fantrax.core.schedule.push({ week: 24, matchups: [{ away: { id: 'fx3' }, home: { id: 'fx6' } }, { away: { id: 'fx4' }, home: { id: 'fx5' } }] });
    const live = await setup(t, playoffs).season({ now: during(24, 2) });
    assert.deepEqual([weekView(live, 23).phase, weekView(live, 24).phase], ['final', 'active']);
});

test('a week marked final by hand is final, and clearing it returns the week to its automatic status', async t => {
    const { live, season, setNow } = setup(t);
    setNow(during(24));
    await live.setWeekFinal(24, true);
    let quarterfinals = (await season({ now: during(24) })).weeks[23];
    assert.deepEqual([quarterfinals.phase, quarterfinals.manualFinal], ['final', true]);
    await live.setWeekFinal(24, false);
    quarterfinals = (await season({ now: during(24) })).weeks[23];
    assert.deepEqual([quarterfinals.phase, quarterfinals.manualFinal], ['active', false]);
    await assert.rejects(live.setWeekFinal(25, true), RangeError, 'a week that has not started');
    await assert.rejects(live.setWeekFinal(99, true), RangeError, 'a week outside the season');
});

test('marking a week final refreshes first, and a failed refresh leaves the week unmarked', async t => {
    const { state, live, season } = setup(t);
    state.down.add('leaders');
    await assert.rejects(live.setWeekFinal(5, true));
    assert.equal((await season()).weeks[4].phase, 'active');
    state.down.clear();
    state.fantrax.core.fetchedAt = '2026-11-04T03:00:00.000Z';
    await live.setWeekFinal(5, true);
    const marked = await season();
    assert.equal(marked.weeks[4].phase, 'final');
    assert.equal(marked.fetchedAt, '2026-11-04T03:00:00.000Z', 'scores were captured before the week was marked');
});

test('live teams show their franchise\'s current identity, and an owner rename shows without a new capture', async t => {
    const { state, live, season } = setup(t);
    await live.refreshLiveSeason();
    const first = (await season()).teams[0];
    assert.deepEqual({ name: first.name, abbreviation: first.abbreviation, logo: first.logo, owner: first.owner, href: first.href },
        { name: 'Franchise 1', abbreviation: 'F1', logo: '/logos/f1.png', owner: 'Owner 1', href: '/teams/1' });
    state.franchises[0] = { ...state.franchises[0], name: 'Paddyville Inferno', logo: '/logos/uploads/inferno.webp' };
    const renamed = (await season()).teams[0];
    assert.deepEqual([renamed.name, renamed.logo, renamed.href], ['Paddyville Inferno', '/logos/uploads/inferno.webp', '/teams/1']);
});

test('a Fantrax team with no franchise shows its Fantrax name and initials, with no logo or team page, and is logged', async t => {
    const { season, warnings } = setup(t);
    const unmapped = (await season()).teams.find(team => team.id === 'fx8')!;
    assert.deepEqual({ name: unmapped.name, abbreviation: unmapped.abbreviation, logo: unmapped.logo, href: unmapped.href, franchiseId: unmapped.franchiseId },
        { name: 'Expansion Hopefuls Club', abbreviation: 'EHC', logo: null, href: null, franchiseId: null });
    assert.deepEqual(warnings.filter(message => message.includes('fx8')).map(message => /league\.fantrax_teams/.test(message)), [true]);
});

test('a Fantrax team mapped to a franchise missing from current_teams is logged as such', async t => {
    const state = league();
    state.franchises = state.franchises.filter(franchise => franchise.id !== 2);
    const { season, warnings } = setup(t, state);
    assert.equal((await season()).teams.find(team => team.id === 'fx2')!.href, null);
    const logged = warnings.filter(message => message.includes('fx2'));
    assert.equal(logged.length, 1);
    assert.match(logged[0], /franchise 2\b.*league\.current_teams/);
    assert.doesNotMatch(logged[0], /fantrax_teams/);
});

test('rostered players and scoring leaders are in the archive exactly when their player ID is an archive player ID', async t => {
    const { season } = setup(t);
    const live = await season();
    const roster = live.teams[0].players.map(player => [player.name, player.inArchive]);
    assert.deepEqual(roster, [['Connor McDavid', true], ['Goalie Rookie', false]]);
    assert.ok(live.leaders.status === 'available');
    assert.deepEqual(live.leaders.value.players.map(player => [player.name, player.inArchive, player.team?.name ?? player.fantraxTeam]),
        [['Connor McDavid', true, 'Franchise 1'], ['Free Agent', false, 'FA']]);
});

test('a saved snapshot that still carries archive IDs assembles from the archive as it is now', async t => {
    const state = league();
    state.saved = structuredClone(state.fantrax);
    // Snapshots captured before player IDs were stored bare kept each leader's archive ID, which may now be stale.
    const [mcdavid, freeAgent] = state.saved.leaders.players as (typeof state.saved.leaders.players[number] & { archiveId: string | null })[];
    mcdavid.archiveId = null;
    freeAgent.archiveId = '*p9*';
    const live = await setup(t, state).season();
    assert.ok(live.leaders.status === 'available');
    assert.deepEqual(live.leaders.value.players.map(player => [player.name, player.inArchive]), [['Connor McDavid', true], ['Free Agent', false]]);
    assert.ok(live.leaders.value.players.every(player => !('archiveId' in player)));
});

test('rosters carry the Fantrax lineup week they belong to', async t => {
    const { season } = setup(t);
    assert.deepEqual((await season()).lineupWeek, { number: 3, startDate: WEEKS[0].startDate, endDate: WEEKS[0].endDate });
});

test('a rostered free agent\'s NHL team reads FA, and a player with no NHL team shows a dash', async t => {
    const state = league();
    state.fantrax.core.players.p1.team = '(N/A)';
    const { season } = setup(t, state);
    assert.deepEqual((await season()).teams[0].players.map(player => [player.name, player.nhlTeam]),
        [['Connor McDavid', 'FA'], ['Goalie Rookie', '—']]);
});

test('the standings draw the playoff line under 6th and give the top 2 seeds byes', async t => {
    const { season } = setup(t);
    const { standings } = await season();
    assert.deepEqual(standings.rows.map(row => [row.team.name, row.bye, row.playoffLineBelow]), [
        ['Franchise 1', true, false], ['Franchise 2', true, false], ['Franchise 3', false, false], ['Franchise 4', false, false],
        ['Franchise 5', false, false], ['Franchise 6', false, true], ['Franchise 7', false, false], ['Expansion Hopefuls Club', false, false],
    ]);
    assert.deepEqual([standings.playoffTeams, standings.byeTeams], [6, 2]);
});

test('the playoff line and byes follow Fantrax\'s first-round seeding, before and after it is seeded', async t => {
    const marks = (live: LiveSeason) => live.standings.rows.map(row => (row.bye ? 'B' : '') + (row.playoffLineBelow ? '_' : '') || '.').join(' ');
    const four = league();
    four.fantrax.core.playoffs.seeding = [{ away: 4, home: 1 }, { away: 3, home: 2 }];
    const fourTeams = await setup(t, four).season();
    assert.deepEqual([fourTeams.standings.playoffTeams, fourTeams.standings.byeTeams], [4, 0]);
    assert.equal(marks(fourTeams), '. . . _ . . . .');
    // Once seeded, Fantrax names the teams: a bye is a pairing with one side, and the teams outside the bracket
    // play consolation games the same week, which don't move the line.
    const seeded = league();
    delete seeded.fantrax.core.playoffs.seeding;
    seeded.fantrax.core.schedule.push({ week: 24, matchups: [
        { away: {}, home: { id: 'fx1' } }, { away: { id: 'fx5' }, home: { id: 'fx4' } }, { away: { id: 'fx2' }, home: {} },
        { away: { id: 'fx6' }, home: { id: 'fx3' } }, { away: { id: 'fx7' }, home: { id: 'fx8' } },
    ] });
    const quarterfinals = await setup(t, seeded).season({ now: during(24) });
    assert.deepEqual([quarterfinals.standings.playoffTeams, quarterfinals.standings.byeTeams], [6, 2]);
    assert.equal(marks(quarterfinals), 'B B . . . _ . .');
    // With neither, Fantrax's playoff team setting draws the line and no one has a bye.
    const unseeded = league();
    delete unseeded.fantrax.core.playoffs.seeding;
    assert.equal(marks(await setup(t, unseeded).season()), '. . . . . _ . .');
});

test('a scores, scoring leaders or roster stats outage hides only that section', async t => {
    for (const outage of ['scores', 'leaders', 'rosterStats'] as const) {
        const state = league();
        state.down.add(outage);
        const live = await setup(t, state).season();
        const sections = { scores: live.scores.status, leaders: live.leaders.status, rosterStats: live.rosterStats.status };
        assert.deepEqual(sections, { scores: 'available', leaders: 'available', rosterStats: 'available', [outage]: 'unavailable' }, outage);
        assert.equal(live.standings.rows.length, 8, `standings still show during a ${outage} outage`);
        assert.equal(live.currentWeek.matchups.length, 4, `matchups still show during a ${outage} outage`);
    }
});

test('the current week has no scores until it starts', async t => {
    const { season } = setup(t);
    const before = await season({ now: OPENING - DAY });
    assert.deepEqual(before.scores, { status: 'available', value: null });
    const live = await season({ now: during(5) });
    assert.ok(live.scores.status === 'available' && live.scores.value);
    assert.deepEqual([live.scores.value.week, live.scores.value.matchups[0].away.score], [5, 15]);
});

test('the whole live season is unavailable when the core snapshot cannot be loaded', async t => {
    const state = league();
    state.down.add('core');
    const { live } = setup(t, state);
    assert.deepEqual(await live.getLiveSeason({ now: during(5) }), { status: 'unavailable', fantraxLeagueId: 'league27' });
});

test('a stale saved snapshot leaves the live season unavailable to every caller that does not allow a stale one', async t => {
    const { live } = setup(t, staleLeague());
    const now = during(6);
    const unavailable = { status: 'unavailable', fantraxLeagueId: 'league27' };
    assert.deepEqual(await live.getLiveSeason({ now }), unavailable);
    assert.deepEqual(await live.getLiveSeason({ now, fresh: true, allowStale: true }), unavailable, 'a fresh read is never stale');
    await assert.rejects(live.getWeekScores(4), /core is down/);
    await assert.rejects(live.setWeekFinal(5, true), /core is down/);
});

test('a caller that allows a stale season gets the saved rosters and schedule with the website\'s standings, leaders and stats', async t => {
    const live = await setup(t, staleLeague()).season({ now: during(6), allowStale: true });
    assert.deepEqual([live.stale, live.fetchedAt], [{ capturedAt: CAPTURED }, iso(during(6))]);
    assert.deepEqual(live.standings.rows.slice(0, 3).map(row => [row.team.name, row.rank, row.record]),
        [['Franchise 2', 1, '5-0-0'], ['Franchise 1', 2, '5-0-0'], ['Franchise 3', 3, '5-0-0']]);
    assert.deepEqual(live.teams[1].players.map(player => player.name), ['Connor McDavid', 'Goalie Rookie'], 'as captured');
    assert.deepEqual([live.currentWeek.number, live.currentWeek.matchups.length, live.weeks[4].phase], [6, 4, 'final']);
    assert.equal(live.leaders.status === 'available' && live.leaders.value.players[0].points, 60);
    assert.equal(live.rosterStats.status, 'available');
});

test('a stale season keeps the saved standings, and their time, when the website\'s fail or are not for exactly its teams', async t => {
    const down = staleLeague();
    down.down.add('standings');
    const missing = staleLeague();
    missing.fantrax.core.standings.pop();
    const replaced = staleLeague();
    replaced.fantrax.core.standings[7].teamId = 'fx9';
    for (const state of [down, missing, replaced]) {
        const live = await setup(t, state).season({ now: during(6), allowStale: true });
        assert.deepEqual([live.fetchedAt, live.standings.rows[0].team.name, live.standings.rows[0].record], [CAPTURED, 'Franchise 1', '4-0-0']);
    }
});

test('a stale season never shows a player ID as a name', async t => {
    const dropped = staleLeague();
    delete dropped.fantrax.core.players.p9;
    const one = await setup(t, dropped).season({ now: during(6), allowStale: true });
    assert.deepEqual(one.teams[1].players.map(player => [player.name, player.position]), [['Connor McDavid', 'C'], ['Unknown player', 'G']]);
    const none = staleLeague();
    none.down.add('players');
    const live = await setup(t, none).season({ now: during(6), allowStale: true });
    assert.ok(live.teams.length === 8 && live.teams.every(team => !team.players.length), 'no rosters without their players\' names');
});

test('a stale season shows leaders and roster stats only from the website', async t => {
    const state = staleLeague();
    state.down.add('leaders').add('rosterStats');
    const live = await setup(t, state).season({ now: during(6), allowStale: true });
    assert.deepEqual([live.leaders.status, live.rosterStats.status], ['unavailable', 'unavailable']);
});

test('a stale season shows a finished week\'s scores only when they were fetched after it ended', async t => {
    const state = staleLeague();
    const { live, setNow } = setup(t, state);
    const score = async (week: number) => (await live.getWeekScores(week, { allowStale: true }))?.matchups[0].away.score;
    setNow(during(6));
    assert.equal(await score(5), 15, 'week 5 was captured partway through, so its scores are read again');
    state.down.add('scores');
    assert.equal(await score(4), 14, 'week 4 was captured after it ended');
    await assert.rejects(score(5), /scores is down/);
    state.down.delete('scores');
    state.fantrax.scores[5].fetchedAt = CAPTURED;
    await assert.rejects(score(5), /before the week ended/, 'nor are partial scores from another cache');
    await assert.rejects(live.getWeekScores(99, { allowStale: true }), RangeError);
    assert.equal(await live.getWeekScores(7, { allowStale: true }), null);
});

test('the scores of a week in progress are unavailable in a stale season unless Fantrax answers for them', async t => {
    const state = staleLeague();
    state.down.add('scores');
    // Later in week 5 itself: the saved scores are for this week, and still partial.
    const { season } = setup(t, state);
    assert.equal((await season({ now: during(5, 6), allowStale: true })).scores.status, 'unavailable');
    state.down.delete('scores');
    const live = await season({ now: during(5, 6), allowStale: true });
    assert.equal(live.scores.status === 'available' && live.scores.value?.matchups[0].away.score, 15);
});

test('allowing a stale season changes nothing while Fantrax answers, or without a saved snapshot', async t => {
    const answering = staleLeague();
    answering.down.clear();
    const { live, season, setNow } = setup(t, answering);
    setNow(during(6));
    const options = { now: during(6) };
    const allowed = await season({ ...options, allowStale: true });
    assert.equal(allowed.stale, null);
    assert.deepEqual(allowed, await season(options));
    assert.deepEqual(await live.getWeekScores(5, { allowStale: true }), await live.getWeekScores(5));
    const empty = staleLeague();
    empty.saved = null;
    assert.deepEqual(await setup(t, empty).live.getLiveSeason({ ...options, allowStale: true }), { status: 'unavailable', fantraxLeagueId: 'league27' });
});

test('fresh reads skip the saved snapshot', async t => {
    const { state, live, season } = setup(t);
    await live.refreshLiveSeason();
    state.fantrax.core.rosters.fx1.push({ id: 'p2', position: 'D', status: 'ACTIVE' });
    state.fantrax.core.players.p2 = { name: 'Traded, Just', position: 'D' };
    const rosterNames = (live: LiveSeason) => live.teams[0].players.map(player => player.name);
    assert.deepEqual(rosterNames(await season()), ['Connor McDavid', 'Goalie Rookie'], 'pages read the saved snapshot');
    assert.deepEqual(rosterNames(await season({ fresh: true })), ['Connor McDavid', 'Goalie Rookie', 'Just Traded']);
});

test('week scores: an unknown week is a RangeError and a week that has not started has none', async t => {
    const { live } = setup(t);
    await assert.rejects(live.getWeekScores(27), RangeError);
    assert.equal(await live.getWeekScores(6), null);
    assert.deepEqual((await live.getWeekScores(2))?.matchups[0].away.score, 12);
});

test('a refresh logs nothing about a playoff schedule that isn\'t three rounds; the live season reports it', async t => {
    const { live, season, warnings } = setup(t, twentyFourWeeks(21));
    await live.refreshLiveSeason();
    assert.deepEqual(warnings.filter(message => /playoff/i.test(message)), []);
    assert.equal((await season()).playoffs.fitsFormat, false);
});

test('a failed refresh publishes nothing', async t => {
    const { state, live, season } = setup(t);
    await live.refreshLiveSeason();
    state.fantrax.core.fetchedAt = '2026-11-04T03:00:00.000Z';
    state.down.add('rosterStats');
    await assert.rejects(live.refreshLiveSeason());
    assert.equal((await season()).fetchedAt, '2026-10-07T00:00:00.000Z');
});

test("a scheduled refresh skips the live season once the Final's correction window has closed, until the next season is opened", async t => {
    const { state, live } = setup(t);
    await live.refreshLiveSeason();
    state.fantrax.core.fetchedAt = '2027-04-20T03:00:00.000Z';
    const windowCloses = Date.parse(WEEKS[25].endDate) + 7 * DAY;
    assert.deepEqual(await live.scheduledRefresh({ now: windowCloses - 1000 }),
        { outcome: 'unchanged', fetchedAt: '2027-04-20T03:00:00.000Z', seasonYear: 2027 }, 'the last correction window is still open');
    state.down.add('core');
    assert.deepEqual(await live.scheduledRefresh({ now: windowCloses }), { outcome: 'frozen' }, 'Fantrax is not contacted');

    state.down.clear();
    state.fantraxTeams = state.fantraxTeams.map(row => ({ ...row, seasonYear: 2028, fantraxLeagueId: 'league28' }));
    state.fantrax.core.seasonYear = 2028;
    assert.equal((await live.scheduledRefresh({ now: windowCloses })).outcome, 'published', 'the next season is open');
});
