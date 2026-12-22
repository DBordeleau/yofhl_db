import type { FranchiseCard } from '@/lib/data/league';
import { directAssets, type RivalryGame, type RivalrySeason, type RivalryTrade, type TradeAsset } from './model';

/** The full rivalry history, as the database read returns it. */
export interface RivalryHistory { teams: FranchiseCard[]; games: RivalryGame[]; seasons: RivalrySeason[]; trades: RivalryTrade[] }

type RecordedResult = Pick<RivalryGame, 'winner' | 'adjusted' | 'note'>;

/**
 * Every game, in the order of the full history. It has one array per field, because similar values
 * side by side compress to about half the size of one object per game.
 */
interface CompactGames {
    /** Each run of consecutive games in the same round, with the number of games in it. */
    rounds: (Pick<RivalryGame, 'year' | 'stage' | 'round' | 'finalRound'> & { games: number })[];
    /** Each game's ID minus the ID of the game before it. */
    idSteps: number[];
    /** Each season identity name with its franchise. `away` and `home` hold positions in this list. */
    sides: { team: number; name: string }[];
    away: number[];
    home: number[];
    awayScores: number[];
    homeScores: number[];
    /** By position, only the games whose result is not simply that the higher score won. */
    recorded: Record<number, RecordedResult>;
}

/** A franchise card without the fantasy points, which the page doesn't show. */
export type RivalryTeam = Omit<FranchiseCard, 'FPF'>;
/** A trade without its own ID and year or its assets' IDs. A list of them is keyed by position. */
export interface PairTrade { date: string; assets: Omit<TradeAsset, 'id'>[] }
/** A season both franchises played, with the fantasy points of each. */
export interface SharedSeason { year: number; pointsA: number; pointsB: number }
export interface PairHistory { games: RivalryGame[]; trades: PairTrade[]; seasons: SharedSeason[] }

/** Every pair's history in the form the Compare teams page sends to the browser. Read it with `pairHistory`. */
export interface CompactHistory {
    teams: RivalryTeam[];
    games: CompactGames;
    seasons: Pick<RivalrySeason, 'year' | 'team' | 'points'>[];
    trades: PairTrade[];
}

const resultFromScores = (away: number, home: number, awayScore: number, homeScore: number): RecordedResult =>
    ({ winner: awayScore === homeScore ? null : awayScore > homeScore ? away : home, adjusted: false, note: null });

function compactGames(games: RivalryGame[]): CompactGames {
    const compact: CompactGames = { rounds: [], idSteps: [], sides: [], away: [], home: [], awayScores: [], homeScores: [], recorded: {} };
    const positions = new Map<string, number>();
    const side = (team: number, name: string) => {
        const key = `${team} ${name}`;
        if (!positions.has(key)) positions.set(key, compact.sides.push({ team, name }) - 1);
        return positions.get(key)!;
    };
    games.forEach(({ id, year, stage, round, finalRound, away, home, awayName, homeName, awayScore, homeScore, winner, adjusted, note }, position) => {
        const current = compact.rounds.at(-1);
        if (current && current.year === year && current.stage === stage && current.round === round && current.finalRound === finalRound) current.games++;
        else compact.rounds.push({ year, stage, round, finalRound, games: 1 });
        compact.idSteps.push(id - (games[position - 1]?.id ?? 0));
        compact.away.push(side(away, awayName));
        compact.home.push(side(home, homeName));
        compact.awayScores.push(awayScore);
        compact.homeScores.push(homeScore);
        const expected = resultFromScores(away, home, awayScore, homeScore);
        if (winner !== expected.winner || adjusted !== expected.adjusted || note !== expected.note) compact.recorded[position] = { winner, adjusted, note };
    });
    return compact;
}

function pairGames({ rounds, idSteps, sides, away, home, awayScores, homeScores, recorded }: CompactGames, a: number, b: number): RivalryGame[] {
    const found: RivalryGame[] = [];
    let position = 0;
    let id = 0;
    for (const { games, ...round } of rounds) {
        for (const end = position + games; position < end; position++) {
            id += idSteps[position];
            const [left, right] = [sides[away[position]], sides[home[position]]];
            if (!(left.team === a && right.team === b) && !(left.team === b && right.team === a)) continue;
            const [awayScore, homeScore] = [awayScores[position], homeScores[position]];
            found.push({ id, ...round, away: left.team, home: right.team, awayName: left.name, homeName: right.name, awayScore, homeScore,
                ...(recorded[position] ?? resultFromScores(left.team, right.team, awayScore, homeScore)) });
        }
    }
    return found;
}

export function compactHistory({ teams, games, seasons, trades }: RivalryHistory): CompactHistory {
    return {
        teams: teams.map(({ ID, Team, Abbreviation, Owner, defunct, Wins, Losses, Ties, championships, finals, LogoUrl }) =>
            ({ ID, Team, Abbreviation, Owner, defunct, Wins, Losses, Ties, championships, finals, LogoUrl })),
        games: compactGames(games),
        seasons: seasons.map(({ year, team, points }) => ({ year, team, points })),
        trades: trades.map(({ date, assets }) => ({ date, assets: assets.map(({ from, to, label, playerId }) => ({ from, to, label, playerId })) })),
    };
}

/** One pair's games in both stages, trades with a direct transfer between them, and shared seasons, each in the order of the full history. */
export function pairHistory({ games, seasons, trades }: CompactHistory, a: number, b: number): PairHistory {
    const pointsB = new Map(seasons.filter(season => season.team === b).map(season => [season.year, season.points]));
    return {
        games: pairGames(games, a, b),
        trades: trades.filter(trade => directAssets(trade, a, b).length > 0),
        seasons: seasons.filter(season => season.team === a && pointsB.has(season.year))
            .map(({ year, points }) => ({ year, pointsA: points, pointsB: pointsB.get(year)! })),
    };
}
