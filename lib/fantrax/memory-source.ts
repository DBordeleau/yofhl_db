// The in-memory live season source, for tests. `fantrax` is what Fantrax would return right now and `saved` is
// the saved snapshot, less than a day old unless `savedIsStale`; `down` lists the Fantrax requests that are failing.
import { sameCapture, type FantraxTeamRow, type FranchiseIdentity, type LiveSeasonSource, type RosterStats, type SourceCore, type SourceLeaders, type WeekScores } from './live-season-source';

interface MemoryCapture {
    core: SourceCore;
    scores: Record<number, WeekScores>;
    leaders: SourceLeaders;
    rosterStats: RosterStats;
}

export interface MemoryState {
    fantraxTeams: FantraxTeamRow[];
    franchises: FranchiseIdentity[];
    archivedPlayerIds: string[];
    fantrax: MemoryCapture;
    saved: MemoryCapture | null;
    /** the saved snapshot is more than a day old, so only a stale read uses it */
    savedIsStale?: boolean;
    /** by season year */
    manualFinalWeeks: Record<number, number[]>;
    /** `standings` and `players` are the website's, which a stale read uses while `core` is down */
    down: Set<Request>;
}

type Request = 'core' | 'scores' | 'leaders' | 'rosterStats' | 'standings' | 'players';

export function createMemorySource(state: MemoryState): LiveSeasonSource {
    const fantrax = (request: Request) => {
        if (state.down.has(request)) throw new Error(`Fantrax ${request} is down`);
        return state.fantrax;
    };
    const saved = () => state.savedIsStale ? null : state.saved;
    const savedFor = (seasonYear: number) => saved()?.core.seasonYear === seasonYear ? saved() : null;
    return {
        fantraxTeams: async () => structuredClone(state.fantraxTeams),
        franchises: async () => structuredClone(state.franchises),
        archivedPlayerIds: async () => [...state.archivedPlayerIds],
        core: async ({ fresh }) => structuredClone(!fresh && saved()?.core || fantrax('core').core),
        weekScores: async week => {
            const scores = saved()?.scores[week.number] ?? fantrax('scores').scores[week.number];
            if (!scores) throw new Error(`Fantrax has no scores for week ${week.number}`);
            return structuredClone(scores);
        },
        scoringLeaders: async ({ seasonYear }) => structuredClone(savedFor(seasonYear)?.leaders ?? fantrax('leaders').leaders),
        rosterStats: async ({ seasonYear }) => structuredClone(savedFor(seasonYear)?.rosterStats ?? fantrax('rosterStats').rosterStats),
        staleSnapshot: async () => state.saved && structuredClone({ core: { ...state.saved.core, players: {} }, scores: state.saved.scores }),
        websiteStandings: async () => {
            const { fetchedAt, standings } = fantrax('standings').core;
            return structuredClone({ fetchedAt, standings });
        },
        playerDirectory: async () => structuredClone(fantrax('players').core.players),
        savedSchedule: async () => state.saved && structuredClone({ seasonYear: state.saved.core.seasonYear, weeks: state.saved.core.weeks }),
        manualFinalWeeks: async seasonYear => [...state.manualFinalWeeks[seasonYear] ?? []],
        setManualFinalWeek: async (seasonYear, week, final) => {
            const weeks = new Set(state.manualFinalWeeks[seasonYear] ?? []);
            if (final) weeks.add(week); else weeks.delete(week);
            state.manualFinalWeeks[seasonYear] = [...weeks].sort((a, b) => a - b);
        },
        capture: async () => {
            for (const request of ['core', 'scores', 'leaders', 'rosterStats'] as const) fantrax(request);
            const changed = !state.saved || !sameCapture(state.saved, state.fantrax, state.fantrax.core.weeks);
            if (changed) {
                state.saved = structuredClone(state.fantrax);
                state.savedIsStale = false;
            }
            return { ...structuredClone(state.fantrax.core), changed };
        },
    };
}
