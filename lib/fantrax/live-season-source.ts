// The live season source port: everything the live season module reads or writes. The production adapter
// (fantrax-source.ts) is Fantrax plus the saved snapshot, manual final weeks and Next's caches; tests use the
// in-memory adapter (memory-source.ts). Shapes here are already checked and in season years; Fantrax's own
// response formats stay in the HTTP client (fantrax-client.ts).
import { isDeepStrictEqual } from 'node:util';
import { fetchedAfterEnd } from './cache-policy';

/** one matchup on the schedule; an unseeded playoff slot is `{ TBD: true }` on both sides, and a bye has one side */
export interface ScheduledMatchup {
    away: { id?: string; name?: string; TBD?: boolean };
    home: { id?: string; name?: string; TBD?: boolean };
}

/** each rostered player's season fantasy points, by Fantrax player ID */
export interface RosterStats {
    fetchedAt: string;
    players: Record<string, { points: number | null; perGame: number | null }>;
}

export interface SourceWeek {
    number: number;
    /** ISO timestamps */
    startDate: string;
    endDate: string;
}

/** a first-round pairing by playoff seed; null is the bye opposite a top seed */
export interface SeedPairing {
    away: number | null;
    home: number | null;
}

/** Fantrax's playoff settings, and its first round's seeding from the schedule. The live season's playoff weeks come from these. */
export interface FantraxPlayoffs {
    numPlayoffTeams?: number;
    lastRegularSeasonPeriod?: number;
    firstPlayoffPeriod?: number;
    /** the first playoff week's pairings by seed, while Fantrax's schedule gives them (before the round is seeded) */
    seeding?: SeedPairing[];
}

/** The core snapshot: if it can't be loaded, the whole live season is unavailable. */
export interface SourceCore {
    fetchedAt: string;
    seasonYear: number;
    teams: { id: string; name: string }[];
    /** sorted by number */
    weeks: SourceWeek[];
    /** the lineup period the rosters belong to; Fantrax keeps it on a separate calendar from the weeks */
    lineupPeriod: SourceWeek | null;
    /** published matchups only: unseeded playoff slots are left out */
    schedule: { week: number; matchups: ScheduledMatchup[] }[];
    standings: { teamId: string; rank: number | null; record: string | null; points: number | null }[];
    rosters: Record<string, { id: string; position: string; status: string }[]>;
    players: Record<string, { name: string; position: string; team?: string }>;
    playoffs: FantraxPlayoffs;
}

/**
 * what a capture reports back: enough to check Fantrax's playoff settings against the league's, and whether it
 * differed from the saved snapshot (and so was published)
 */
export type CapturedSeason = Pick<SourceCore, 'fetchedAt' | 'seasonYear' | 'weeks' | 'playoffs'> & { changed: boolean };

/** a capture as a source stores it: its league responses and other sections, and each week's scores */
type Capture = { scores: Record<number, { fetchedAt: string }> };

/**
 * The change rule: whether a new capture holds the same Fantrax data as the saved one. Only our own fetch times (on
 * each section, the league responses, the scoring leaders and the roster stats, and on each week's scores) are
 * ignored; every other difference counts, with no field whitelist, so a field Fantrax moves by itself costs one more
 * save rather than hiding a real change. The one fetch time that counts is the first after a week ends: the same
 * scores are now the week's final result, so that capture is a change.
 */
export function sameCapture<T extends Capture>(saved: T, captured: T, weeks: SourceWeek[]): boolean {
    const finishesWeek = weeks.some(week => {
        const before = saved.scores[week.number], after = captured.scores[week.number];
        return before && after && !fetchedAfterEnd(before, week) && fetchedAfterEnd(after, week);
    });
    return !finishesWeek && isDeepStrictEqual(withoutFetchTimes(saved), withoutFetchTimes(captured));
}

function withoutFetchTimes(capture: Capture) {
    // As the saved snapshot stores it, so a field left undefined compares as absent.
    const { scores, ...sections }: Capture & Record<string, unknown> = JSON.parse(JSON.stringify(capture));
    for (const part of [...Object.values(sections), ...Object.values(scores ?? {})]) {
        if (part && typeof part === 'object') delete (part as { fetchedAt?: string }).fetchedAt;
    }
    return { scores, ...sections };
}

/** the saved snapshot's season year and schedule */
export type SavedSchedule = { seasonYear: number; weeks: SourceWeek[] };

export interface WeekScores {
    fetchedAt: string;
    week: number;
    matchups: {
        away: { teamId: string; score: number; gamesPlayed: number };
        home: { teamId: string; score: number; gamesPlayed: number };
    }[];
}

export interface SourceLeaders {
    fetchedAt: string;
    players: { id: string; name: string; position: string; points: number; perGame: number | null; teamId: string | null; team: string }[];
}

/** the saved snapshot however old it is: its week scores, and its core with no names for its players */
export interface StaleSnapshot {
    core: SourceCore;
    scores: Record<number, WeekScores>;
}

/** a row of league.fantrax_teams */
export interface FantraxTeamRow {
    seasonYear: number;
    fantraxLeagueId: string;
    fantraxTeamId: string;
    franchiseId: number;
}

/** The live season's Fantrax league: the one league.fantrax_teams maps for its latest season year. */
export function liveFantraxLeagueId(rows: FantraxTeamRow[]): string {
    const leagueId = rows[0]?.fantraxLeagueId;
    if (!leagueId) throw new Error("league.fantrax_teams has no Fantrax league; add the season's fantrax block to league.yml and import it");
    return leagueId;
}

/** The live season's year: the latest season year league.fantrax_teams maps, or undefined when it maps none. */
export const liveFantraxSeasonYear = (rows: FantraxTeamRow[]): number | undefined => rows[0]?.seasonYear;

/** a franchise's current identity, from league.current_teams */
export interface FranchiseIdentity {
    id: number;
    name: string;
    abbreviation: string;
    logo: string | null;
    owner: string | null;
}

export interface LiveSeasonSource {
    /** the latest season's rows of league.fantrax_teams */
    fantraxTeams(): Promise<FantraxTeamRow[]>;
    franchises(): Promise<FranchiseIdentity[]>;
    /** archive player IDs */
    archivedPlayerIds(): Promise<string[]>;
    /** `fresh` reads the league and player directory from Fantrax, not the saved snapshot or the caches; the saved snapshot still serves its scores, leaders and roster stats */
    core(options: { fresh: boolean }): Promise<SourceCore>;
    // `core` is the one this source returned for the same read, so a source can serve these from what it read then.
    /** once the week has ended, only scores fetched after its end */
    weekScores(week: SourceWeek, core: SourceCore): Promise<WeekScores>;
    scoringLeaders(core: SourceCore): Promise<SourceLeaders>;
    rosterStats(core: SourceCore): Promise<RosterStats>;
    // The next three are for a caller that allows a stale season, once `core` has failed. The other reads take a stale
    // snapshot's core too, and then never answer from the saved snapshot.
    /** the saved snapshot however old it is, or null when there is none */
    staleSnapshot(): Promise<StaleSnapshot | null>;
    /** the standings from Fantrax's website, which needs no API key */
    websiteStandings(core: SourceCore): Promise<Pick<SourceCore, 'fetchedAt' | 'standings'>>;
    /** the player directory, or while it can't be read, every scorer and rostered player from Fantrax's website */
    playerDirectory(core: SourceCore): Promise<SourceCore['players']>;
    /**
     * The saved snapshot's season year and weeks however old it is, or null when there is none. Cached until a
     * capture publishes or the league configuration changes, never on a timer, so asking it again costs nothing.
     */
    savedSchedule(): Promise<SavedSchedule | null>;
    manualFinalWeeks(seasonYear: number): Promise<number[]>;
    setManualFinalWeek(seasonYear: number, week: number, final: boolean): Promise<void>;
    /**
     * Capture every Fantrax request, then save the capture as the saved snapshot and publish it, unless it matches
     * the saved snapshot by the change rule (`sameCapture`). Saves only if every request
     * succeeds.
     */
    capture(): Promise<CapturedSeason>;
}
