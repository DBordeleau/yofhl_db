// The production live season source: Fantrax over HTTP, the saved snapshot (league.fantrax_snapshots), manual
// final weeks and Next's caches. The live season's Fantrax league comes from league.fantrax_teams: its latest
// season year. Scheduled jobs refresh the caches; their 24-hour expiry remains a fallback if a job is missed.
import { sql } from 'drizzle-orm';
import { revalidateTag, unstable_cache } from 'next/cache';
import { cache } from 'react';
import { cached, rows } from '@/lib/data/db';
import { getArchivedPlayerIds, getFranchiseCards } from '@/lib/data/league';
import { DAY, FANTRAX_CURRENT_TAG, FANTRAX_TAG, fetchedAfterEnd, finalWeeksTag, isFrozenSeason, scoresAreArchived } from './cache-policy';
import { createFantraxClient, readCore, toWeekScores, type SavedLiveSeason, type FantraxLeague, type MatchupScores } from './fantrax-client';
import {
    liveFantraxLeagueId, liveFantraxSeasonYear, sameCapture, type FantraxTeamRow, type LiveSeasonSource, type SavedSchedule, type SourceCore, type SourceWeek,
} from './live-season-source';
import { LIVE_SEASON_YEAR } from './live-season-year';

const fantraxClient = createFantraxClient();

const latestFantraxTeamsQuery = sql`
    select season_year as "seasonYear", fantrax_league_id as "fantraxLeagueId", fantrax_team_id as "fantraxTeamId", franchise_id as "franchiseId"
    from league.fantrax_teams where season_year = ${LIVE_SEASON_YEAR}
    order by fantrax_team_id`;
// The importer fills the table from league.yml and clears the league cache.
const getFantraxTeams = cached(() => rows<FantraxTeamRow>(latestFantraxTeamsQuery), 'fantrax-teams');
const liveLeagueId = async () => liveFantraxLeagueId(await getFantraxTeams());

const archivedPlayerIds = async () => (await getArchivedPlayerIds()).map(player => player.id);

/** the stored saved snapshot (or only `part` of it), uncached, or null when there is none */
async function readStoredSnapshot<T = SavedLiveSeason>(leagueId: string, part = sql`data`): Promise<T | null> {
    const [stored] = await rows<{ part: T }>(sql`select ${part} as part from league.fantrax_snapshots where league_id = ${leagueId}`);
    return stored?.part ?? null;
}

// The saved snapshot's cache, built once per league rather than on every read.
const savedSnapshots = new Map<string, () => Promise<SavedLiveSeason | null>>();
function getSavedSnapshot(leagueId: string) {
    let read = savedSnapshots.get(leagueId);
    // unstable_cache keys on its loader's source text, so the loader keeps the text, query and indentation included,
    // its cache entries were made with, rather than calling readStoredSnapshot.
    if (!read) savedSnapshots.set(leagueId, read = unstable_cache(async () => (await rows<{ data: SavedLiveSeason }>(sql`
    select data from league.fantrax_snapshots where league_id = ${leagueId}
`))[0]?.data ?? null, ['fantrax-saved-snapshot-v2', leagueId], {
        revalidate: DAY, tags: [FANTRAX_TAG, FANTRAX_CURRENT_TAG],
    }));
    return read();
}
/**
 * the saved snapshot, or null when it is missing or more than a day old; a frozen season's saved snapshot is
 * final, so it never goes stale
 */
async function getSavedLiveSeason(leagueId: string, liveSeasonYear: number | undefined) {
    const saved = await getSavedSnapshot(leagueId);
    if (!saved) return null;
    const now = Date.now();
    return now - Date.parse(saved.source.fetchedAt) < DAY * 1000 || isFrozenSeason(readCore(saved.source, {}), liveSeasonYear, now) ? saved : null;
}

// What the scheduled refresh asks before contacting Fantrax. Only a publish (which expires FANTRAX_CURRENT_TAG)
// changes the saved snapshot's schedule, and opening the next season clears the league cache; no timer expires it,
// so a frozen season's scheduled runs answer from here without a query.
const getSavedSchedule = cached(async (leagueId: string): Promise<SavedSchedule | null> => {
    const source = await readStoredSnapshot<FantraxLeague>(leagueId, sql`data -> 'source'`);
    if (!source) return null;
    const { seasonYear, weeks } = readCore(source, {});
    return { seasonYear, weeks };
}, 'fantrax-saved-schedule', () => [FANTRAX_CURRENT_TAG]);

function saveSnapshotQuery(leagueId: string, data: SavedLiveSeason) {
    return sql`insert into league.fantrax_snapshots as stored (league_id, data)
        values (${leagueId}, ${JSON.stringify(data)}::jsonb)
        on conflict (league_id) do update set data = excluded.data
        where excluded.data #>> '{source,fetchedAt}' >= stored.data #>> '{source,fetchedAt}'`;
}

// Manual final weeks, stored by Fantrax period.
const getManualFinalPeriods = (leagueId: string, seasonYear: number): Promise<number[]> =>
    unstable_cache(async () => (await rows<{ period: number }>(sql`
        select period from league.fantrax_final_weeks
        where league_id = ${leagueId} and season_year = ${seasonYear} order by period
    `)).map(row => row.period), ['fantrax-manual-finals', leagueId, String(seasonYear)], {
        revalidate: false, tags: [finalWeeksTag(seasonYear)],
    })();

function finalWeekQuery(leagueId: string, seasonYear: number, period: number, final: boolean) {
    return final ? sql`
        insert into league.fantrax_final_weeks (league_id, season_year, period)
        values (${leagueId}, ${seasonYear}, ${period}) on conflict do nothing
    ` : sql`
        delete from league.fantrax_final_weeks
        where league_id = ${leagueId} and season_year = ${seasonYear} and period = ${period}
    `;
}

const getDailyFantrax = (leagueId: string): Promise<FantraxLeague> => unstable_cache(() => fantraxClient.league(leagueId), ['fantrax-daily-v4', leagueId],
    { revalidate: DAY, tags: [FANTRAX_TAG, FANTRAX_CURRENT_TAG] })();
const getPlayerDirectory = unstable_cache(() => fantraxClient.playerDirectory(), ['fantrax-player-directory', 'NHL'], { revalidate: 7 * DAY, tags: [FANTRAX_TAG] });

// A new standings snapshot must never label scores from an older snapshot as Final, and neither must the week's end:
// an ended week has its own entry, so it is never answered with scores cached before the end.
const getDailyScores = (leagueId: string, week: number, snapshotFetchedAt: string, ended: boolean) => unstable_cache(() => fantraxClient.weekScores(leagueId, week),
    ['fantrax-matchup-scores-v2', leagueId, String(week), snapshotFetchedAt, ...(ended ? ['ended'] : [])], { revalidate: DAY, tags: [FANTRAX_TAG] })();
const getArchivedScores = (leagueId: string, week: number) => unstable_cache(() => fantraxClient.weekScores(leagueId, week),
    ['fantrax-final-scores', leagueId, String(week)], { revalidate: false, tags: [FANTRAX_TAG] })();
async function getCachedWeekScores({ leagueId, saved }: CoreRead, week: SourceWeek, snapshotFetchedAt: string): Promise<MatchupScores> {
    const ended = Date.now() > Date.parse(week.endDate);
    const scores = saved?.scores[week.number];
    if (scores && (!ended || fetchedAfterEnd(scores, week))) return scores;
    // Fetch once more after the correction window before retaining a final result.
    return scoresAreArchived(week.endDate) ? getArchivedScores(leagueId, week.number) : getDailyScores(leagueId, week.number, snapshotFetchedAt, ended);
}

// Resolve outside the daily caches: nested unstable_cache calls bypass the inner cache.
const getCachedScoringSeason = unstable_cache((leagueId: string, seasonYear: number) => fantraxClient.scoringSeason(leagueId, seasonYear),
    ['fantrax-scoring-season'], { revalidate: 7 * DAY, tags: [FANTRAX_TAG] });
// Next supplies React.cache in server renders; standalone scripts use React 18.
const getScoringSeason = typeof cache === 'function' ? cache(getCachedScoringSeason) : getCachedScoringSeason;

const getDailyLeaders = unstable_cache((leagueId: string, seasonYear: number, seasonCode: string) =>
    fantraxClient.scoringLeaders(leagueId, seasonYear, seasonCode),
['fantrax-scoring-leaders-top-10-per-game-v2'], { revalidate: DAY, tags: [FANTRAX_TAG, FANTRAX_CURRENT_TAG] });
const getDailyRosterStats = unstable_cache((leagueId: string, seasonYear: number, seasonCode: string) =>
    fantraxClient.rosterStats(leagueId, seasonYear, seasonCode),
['fantrax-roster-stats-v2'], { revalidate: DAY, tags: [FANTRAX_TAG, FANTRAX_CURRENT_TAG] });

// What a stale season reads besides the saved snapshot. Fantrax's website answers without an API key.
const getDailyWebsiteStandings = unstable_cache(async (leagueId: string) => {
    const fetchedAt = new Date().toISOString();
    return { fetchedAt, standings: (await fantraxClient.standingsTable(leagueId)).map(({ teamId, rank, wins, losses, ties, pointsFor }) =>
        ({ teamId, rank, record: `${wins}-${losses}-${ties}`, points: pointsFor })) };
}, ['fantrax-website-standings'], { revalidate: DAY, tags: [FANTRAX_TAG, FANTRAX_CURRENT_TAG] });
// Shaped as the player directory: the table's names are already "First Last", and "(N/A)" is the directory's free agent.
const getDailyWebsitePlayers = unstable_cache(async (leagueId: string, seasonYear: number): Promise<SourceCore['players']> =>
    Object.fromEntries((await fantraxClient.playerTable(leagueId, seasonYear)).map(({ id, name, positions, nhlTeam }) =>
        [id, { name, position: positions.join(','), team: nhlTeam ?? '(N/A)' }])),
['fantrax-website-players'], { revalidate: DAY, tags: [FANTRAX_TAG, FANTRAX_CURRENT_TAG] });

/** the saved snapshot's section when the snapshot is for `seasonYear`, otherwise the daily cache's */
const savedOrDaily = <T>(fromSaved: (saved: SavedLiveSeason) => T, daily: (leagueId: string, seasonYear: number, seasonCode: string) => Promise<T>) =>
    async ({ leagueId, saved }: CoreRead, seasonYear: number): Promise<T> => {
        if (saved?.source.info.seasonYear === seasonYear) return fromSaved(saved);
        return daily(leagueId, seasonYear, await getScoringSeason(leagueId, seasonYear));
    };
const getCachedLeaders = savedOrDaily(saved => saved.leaders, getDailyLeaders);
const getCachedRosterStats = savedOrDaily(saved => saved.rosterStats, getDailyRosterStats);

/**
 * Capture every request, then save the capture as the saved snapshot and publish it, only if every request
 * succeeds and the capture differs from the saved snapshot. An unchanged capture leaves the saved snapshot, its
 * capture time and the live season's caches as they are.
 */
async function captureAndSave(leagueId: string): Promise<{ data: SavedLiveSeason; changed: boolean }> {
    const data = await fantraxClient.capture(leagueId, { scoringSeason: getScoringSeason });
    // The stored row itself, not the cached copy, so the comparison is with what a save would replace.
    const stored = await readStoredSnapshot(leagueId);
    if (stored && sameCapture(stored, data, readCore(data.source, {}).weeks)) return { data, changed: false };
    await rows(saveSnapshotQuery(leagueId, data));
    revalidateTag(FANTRAX_CURRENT_TAG);
    return { data, changed: true };
}

/** what a core was read with: its league, and the saved snapshot (null when missing or, in season, more than a day old, and for a stale snapshot's own core) */
type CoreRead = { leagueId: string; saved: SavedLiveSeason | null };
// One read of the live season looks the saved snapshot up once, as its core is built; week scores, scoring
// leaders and roster stats are served from the same lookup through the core they are passed.
const coreReads = new WeakMap<SourceCore, CoreRead>();
function readWith(core: SourceCore): CoreRead {
    const read = coreReads.get(core);
    if (!read) throw new Error('The Fantrax source was passed a core it did not return');
    return read;
}

export const fantraxSource: LiveSeasonSource = {
    fantraxTeams: getFantraxTeams,
    franchises: async () => (await getFranchiseCards()).map(card => ({
        id: card.ID, name: card.Team, abbreviation: card.Abbreviation, logo: card.LogoUrl, owner: card.Owner,
    })),
    archivedPlayerIds,
    async core({ fresh }) {
        const mapping = await getFantraxTeams();
        const leagueId = liveFantraxLeagueId(mapping);
        // A fresh core skips the saved snapshot's league responses; its scores, leaders and roster stats don't.
        const [saved, league, players] = await Promise.all([
            getSavedLiveSeason(leagueId, liveFantraxSeasonYear(mapping)),
            fresh ? fantraxClient.league(leagueId) : null,
            fresh ? fantraxClient.playerDirectory() : getPlayerDirectory(),
        ]);
        // The saved snapshot's league responses, or the daily cache's when it is missing or stale.
        const core = readCore(league ?? saved?.source ?? await getDailyFantrax(leagueId), players);
        coreReads.set(core, { leagueId, saved });
        return core;
    },
    weekScores: async (week, core) => toWeekScores(await getCachedWeekScores(readWith(core), week, core.fetchedAt)),
    scoringLeaders: async core => getCachedLeaders(readWith(core), core.seasonYear),
    rosterStats: async core => getCachedRosterStats(readWith(core), core.seasonYear),
    async staleSnapshot() {
        const leagueId = await liveLeagueId();
        const saved = await getSavedSnapshot(leagueId);
        if (!saved) return null;
        const core = readCore(saved.source, {});
        coreReads.set(core, { leagueId, saved: null });
        return { core, scores: Object.fromEntries(Object.entries(saved.scores).map(([week, scores]) => [week, toWeekScores(scores)])) };
    },
    websiteStandings: async core => getDailyWebsiteStandings(readWith(core).leagueId),
    async playerDirectory(core) {
        try {
            return await getPlayerDirectory();
        } catch (error) {
            console.error('Player directory unavailable, reading names from the player table:', error);
            return getDailyWebsitePlayers(readWith(core).leagueId, core.seasonYear);
        }
    },
    savedSchedule: async () => getSavedSchedule(await liveLeagueId()),
    manualFinalWeeks: async seasonYear => getManualFinalPeriods(await liveLeagueId(), seasonYear),
    async setManualFinalWeek(seasonYear, week, final) {
        await rows(finalWeekQuery(await liveLeagueId(), seasonYear, week, final));
        revalidateTag(finalWeeksTag(seasonYear));
    },
    async capture() {
        const { data, changed } = await captureAndSave(await liveLeagueId());
        const { fetchedAt, seasonYear, weeks, playoffs } = readCore(data.source, {});
        return { fetchedAt, seasonYear, weeks, playoffs, changed };
    },
};
