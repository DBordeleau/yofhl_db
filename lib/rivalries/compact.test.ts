import { test } from 'node:test';
import assert from 'node:assert/strict';
import { compactHistory, pairHistory, type RivalryHistory } from './compact';
import { directAssets, pairSummary, type RivalryGame, type RivalryTrade } from './model';
import regularSeason from './regular-season-history.json';

const history = (parts: Partial<RivalryHistory>): RivalryHistory => ({ teams: [], games: [], seasons: [], trades: [], ...parts });
// The page sends the compact form from the server to the browser, so every test sends it as text too.
const sent = (full: RivalryHistory): ReturnType<typeof compactHistory> => JSON.parse(JSON.stringify(compactHistory(full)));

const regularGames: RivalryGame[] = regularSeason.games.map(game => ({ ...game, stage: 'regular' }));
const franchises = [...new Set(regularGames.flatMap(game => [game.away, game.home]))].sort((x, y) => x - y);
const pairs = franchises.flatMap((a, index) => franchises.slice(index + 1).map(b => [a, b]));

test('every pair keeps its regular-season games, season identity names and summary', () => {
    const compact = sent(history({ games: regularGames }));
    assert.equal(pairs.length, 91);
    for (const [a, b] of pairs) {
        const expected = pairSummary(regularGames, a, b);
        assert(expected.meetings.length > 0);
        assert.deepEqual(pairSummary(pairHistory(compact, a, b).games, a, b), expected, `${a} against ${b}`);
    }
});

test('playoff games keep season identity names, adjusted scores, notes and recorded winners', () => {
    const playoff: RivalryGame = { id: 40, year: 2024, stage: 'playoff', round: 1, finalRound: 3, away: 4, home: 5,
        awayName: 'Hamhung Hall Monitors', homeName: 'Paddyville Lucifers', awayScore: 100.25, homeScore: 90.5, winner: 4, adjusted: false, note: null };
    const games: RivalryGame[] = [
        // The lower score advanced, and the scores were adjusted.
        { ...playoff, id: 52, round: 3, away: 5, home: 4, awayName: playoff.homeName, homeName: playoff.awayName, awayScore: 110, homeScore: 109.75, winner: 4, adjusted: true, note: 'Decided on a tiebreak' },
        { ...playoff, id: 51, round: 2, winner: null },
        { ...playoff, id: 47, home: 6, homeName: 'Another club', winner: 6 },
        playoff,
        // The same franchise in the same season, spelled another way.
        { ...playoff, id: -20240302, stage: 'regular', round: 3, finalRound: 21, awayName: 'The Hamhung Hall Monitors', awayScore: 80, homeScore: 80, winner: null },
    ];
    const found = pairHistory(sent(history({ games })), 4, 5).games;
    assert.deepEqual(found, [games[0], games[1], games[3], games[4]]);
    assert.deepEqual(pairSummary(found, 4, 5), pairSummary(games, 4, 5));
});

test('every pair keeps the points of the seasons it shared, newest first', () => {
    const seasons = [...regularSeason.standings].sort((x, y) => y.year - x.year);
    const compact = sent(history({ seasons }));
    for (const [a, b] of pairs) {
        const expected = seasons.filter(season => season.team === a).flatMap(({ year, points }) => {
            const other = seasons.find(season => season.team === b && season.year === year);
            return other ? [{ year, pointsA: points, pointsB: other.points }] : [];
        });
        assert.deepEqual(pairHistory(compact, a, b).seasons, expected, `${a} against ${b}`);
    }
});

test('a pair keeps the trades with a direct transfer between them, with every asset of a trade among three franchises', () => {
    const asset = (id: string, from: number | null, to: number | null, label: string, playerId: string | null = null) => ({ id, from, to, label, playerId });
    const trades: RivalryTrade[] = [
        { id: 'newest', date: '2025-02-01', year: 2025, assets: [asset('1', 5, 4, 'Round 2 pick'), asset('2', 4, 5, 'Player A', 'a')] },
        { id: 'three', date: '2024-11-30', year: 2025, assets: [asset('3', 4, 5, 'Player B', 'b'), asset('4', 5, 6, 'Player C', 'c'), asset('5', 6, 4, 'Round 1 pick'), asset('6', null, 5, 'Unknown')] },
        { id: 'others', date: '2024-01-15', year: 2024, assets: [asset('7', 4, 6, 'Player D', 'd'), asset('8', 6, 5, 'Player E', 'e')] },
    ];
    const compact = sent(history({ trades }));
    for (const [a, b, dates] of [[4, 5, ['2025-02-01', '2024-11-30']], [5, 6, ['2024-11-30', '2024-01-15']], [4, 6, ['2024-11-30', '2024-01-15']], [4, 7, []]] as const) {
        const found = pairHistory(compact, a, b).trades;
        assert.deepEqual(found.map(trade => trade.date), dates);
        const withoutIds = (assets: RivalryTrade['assets']) => assets.map(({ from, to, label, playerId }) => ({ from, to, label, playerId }));
        const expected = trades.filter(trade => directAssets(trade, a, b).length);
        assert.deepEqual(found.map(trade => directAssets(trade, a, b)), expected.map(trade => withoutIds(directAssets(trade, a, b))));
        assert.deepEqual(found.map(trade => trade.assets), expected.map(trade => withoutIds(trade.assets)));
    }
});
