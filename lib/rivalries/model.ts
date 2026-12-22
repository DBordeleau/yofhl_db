import { roundName } from '@/lib/league';

export interface RivalryGame {
    id: number;
    year: number;
    stage: 'regular' | 'playoff';
    round: number;
    finalRound: number;
    away: number;
    home: number;
    awayName: string;
    homeName: string;
    awayScore: number;
    homeScore: number;
    winner: number | null;
    adjusted: boolean;
    note: string | null;
}

export interface RivalrySeason { year: number; team: number; points: number; wins: number; losses: number; ties: number }
export interface TradeAsset { id: string; from: number | null; to: number | null; label: string; playerId: string | null }
export interface RivalryTrade { id: string; date: string; year: number; assets: TradeAsset[] }

export const roundLabel = (game: RivalryGame) => game.stage === 'regular' ? `Period ${game.round}` : roundName(game.round, game.finalRound);
export const gameScore = (game: RivalryGame, team: number) => game.away === team ? game.awayScore : game.homeScore;

export function rivalryGames(games: RivalryGame[], a: number, b: number) {
    return games.filter(game => (game.awayScore !== 0 || game.homeScore !== 0)
        && ((game.away === a && game.home === b) || (game.away === b && game.home === a)))
        .sort((x, y) => y.year - x.year || y.round - x.round);
}

// Reads only `assets`. The other fields are allowed so that a whole trade can be passed as an object literal.
export function directAssets<T extends Pick<TradeAsset, 'from' | 'to'>>(trade: Partial<Omit<RivalryTrade, 'assets'>> & { assets: T[] }, a: number, b: number) {
    return trade.assets.filter(asset => (asset.from === a && asset.to === b) || (asset.from === b && asset.to === a));
}

export function pairSummary(games: RivalryGame[], a: number, b: number) {
    const meetings = rivalryGames(games, a, b);
    // Adjusted scores preserve the recorded winner, but cannot establish a real margin.
    const closest = meetings.filter(game => !game.adjusted && (game.winner !== null || game.stage === 'regular'))
        .sort((x, y) => Math.abs(x.awayScore - x.homeScore) - Math.abs(y.awayScore - y.homeScore))[0] ?? null;
    return { meetings, closest, winsA: meetings.filter(game => game.winner === a).length, winsB: meetings.filter(game => game.winner === b).length,
        pointsA: meetings.reduce((sum, game) => sum + Math.round(gameScore(game, a) * 100), 0) / 100,
        pointsB: meetings.reduce((sum, game) => sum + Math.round(gameScore(game, b) * 100), 0) / 100,
        ties: meetings.filter(game => game.stage === 'regular' && game.winner === null && game.awayScore === game.homeScore).length,
        undecided: meetings.filter(game => game.winner === null && (game.stage === 'playoff' || game.awayScore !== game.homeScore)).length };
}
