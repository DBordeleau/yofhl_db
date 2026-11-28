import { sql } from 'drizzle-orm';
import { rows } from '../data/db';
import { COACHS_CORNER_TAG, episodeTag, getPlayerSnapshot, pilotEpisode, type Episode } from '../data/coachs-corner';
import { episodeFrom } from './episode';
import { snapshotMessage } from './player-snapshot';
import type { FlashbackWeek, FlashbackWeekKey } from './script';
import type { Timeline } from './timeline';
import { loadStudioTeams } from './studio-teams';
import { findPlayer, flashbackCut, teamDiagnostics, type FlashbackSnapshot, type FlashbackSnapshots } from './teams';

export interface EpisodeInput { id: number | null; slug: string; script: string; publish?: boolean }
export interface EpisodeWrite { id: number; slug: string; oldSlug: string | null; publicChanged: boolean }
/** `notices` are what the producer should know about a save that went through, such as flashback cuts that will show static */
export type SaveResult = (EpisodeWrite & { notices: string[] }) | { error: string };

/** Only public changes invalidate the archive, navigation, and affected episodes. */
export function publicationEffects(change: EpisodeWrite) {
    const slugs = [...new Set([change.oldSlug, change.slug].filter((slug): slug is string => !!slug))];
    return {
        tags: change.publicChanged ? [COACHS_CORNER_TAG, ...slugs.map(episodeTag)] : [],
        paths: ['/admin/coachs-corner', `/admin/coachs-corner/${change.id}`,
            ...(change.publicChanged ? ['/coachs-corner', ...slugs.map(slug => `/coachs-corner/${slug}`)] : [])],
    };
}

const cleanSlug = (raw: string) => raw.toLowerCase().normalize('NFD').replace(/[^a-z0-9]+/g, '-').slice(0, 80).replace(/^-+|-+$/g, '');
/** the unique violation a write hit, with the constraint or index it broke when the driver names one; null for any other error */
const uniqueViolation = (error: unknown): { constraint?: string } | null => {
    if (!error || typeof error !== 'object') return null;
    if ('code' in error && error.code === '23505') return 'constraint' in error && typeof error.constraint === 'string' ? { constraint: error.constraint } : {};
    return 'cause' in error ? uniqueViolation(error.cause) : null;
};
const PUBLISHED_WEEK = 'coachs_corner_one_published_week';

const cutCount = (n: number) => `${n} ${n === 1 ? 'cut' : 'cuts'} will show static`;
/**
 * One notice per copied flashback week and reason for the cuts that will show static (flashbackCut, which the monitor
 * also goes by): the week has no team snapshot and the cut names a team, or the week's player snapshot lacks a player the cut cites.
 */
const staticFlashbackNotices = (monitor: Timeline['monitor'], flashbacks: FlashbackSnapshots): string[] => {
    const weeks = new Map<FlashbackWeekKey, { teamless: Set<number>; lacking: Set<number>; missing: Set<string> }>();
    for (const cut of monitor) {
        if (!cut.flashbackWeek) continue;
        const drawn = flashbackCut({ value: cut.value, flashbackWeek: cut.flashbackWeek }, flashbacks);
        if ('static' in drawn && drawn.static === 'uncopied') continue;
        const week = weeks.get(cut.flashbackWeek) ?? { teamless: new Set(), lacking: new Set(), missing: new Set() };
        weeks.set(cut.flashbackWeek, week);
        if ('shows' in drawn) continue;
        if (drawn.static === 'teamless') week.teamless.add(cut.line);
        else if (drawn.static === 'lacking') { week.lacking.add(cut.line); drawn.missing.forEach(ref => week.missing.add(ref.name)); }
    }
    return [...weeks].flatMap(([key, week]) => {
        const named = key === 'pilot' ? 'the pilot' : key;
        return [
            ...(week.teamless.size ? [`Flashback to ${named}: source has no team snapshot, ${cutCount(week.teamless.size)}.`] : []),
            ...(week.lacking.size ? [`Flashback to ${named}: source’s player snapshot lacks ${[...week.missing].join(', ')}, ${cutCount(week.lacking.size)}.`] : []),
        ];
    });
};

/** the one episode other than `self` published as that season and week, with the snapshots it aired with */
const publishedAs = async (season: number | null, week: number | null, self: number | null) => {
    const [found] = await rows<{ title: string; slug: string } & FlashbackSnapshot>(sql`select title, slug, teams, players from league.coachs_corner_episodes
        where season = ${season} and week = ${week} and published_at is not null and id <> ${self ?? 0} limit 1`);
    return found ?? null;
};

/** A flashback week's copy of the snapshots it aired with: the bundled pilot's, or the one other episode published as that season and week. */
const copyFlashbackWeek = async (week: FlashbackWeek, self: number | null): Promise<FlashbackSnapshot | null> => {
    const found = 'pilot' in week.source ? pilotEpisode() : await publishedAs(week.source.season, week.source.week, self);
    return found && { teams: found.teams, players: found.players };
};

// Called only by authenticated server actions. Keeping writes here also lets the
// actual SQL and cache effects be tested against disposable Postgres.
export async function saveEpisodeRecord(input: EpisodeInput): Promise<SaveResult> {
    if (input.id !== null && (!Number.isSafeInteger(input.id) || input.id <= 0)) return { error: 'Invalid episode ID.' };
    const episode = episodeFrom(input.script);
    const { summary } = episode;
    const publish = input.publish === true;
    if (publish && episode.hasErrors) return { error: 'Fix the errors in the script before publishing.' };
    const slug = cleanSlug(input.slug || episode.meta.title || 'episode');
    if (!slug) return { error: 'Give the episode a URL slug.' };
    if (['local', 'audio-preview'].includes(slug)) return { error: 'That URL is reserved. Choose another slug.' };
    const { title, season, week } = summary;
    // slugs lead with the season year (GLOSSARY.md), never Fantrax's start year; a slug with no year is fine
    const slugYear = /^(\d{4})-/.exec(slug)?.[1];
    if (publish && slugYear && Number(slugYear) !== season) return { error: `The slug starts with ${slugYear}, but the episode is about season ${season ?? '(none)'}. Start it with the season year, the year the season ends in.` };
    // An episode keeps the snapshots it aired with (docs/adr/0013): a publish fetches only the players the stored
    // rows don't resolve, the studio team list only when no team snapshot is stored, and only the flashback weeks
    // (docs/adr/0012) with cuts that no flashback snapshot is stored for. A draft save writes none of them.
    let snapshot: string | null = null;
    let teamSnapshot: string | null = null;
    let flashbackSnapshots: string | null = null;
    let notices: string[] = [];
    if (publish) {
        // like a week no published episode holds, a flashback with cuts and no season to look in can't be copied
        const seasonless = episode.seasonlessFlashbacks.filter(block => block.cuts > 0);
        if (seasonless.length) return { error: seasonless.map(block => `Line ${block.line}: ${block.header} names no season, and the episode has no season: to look in. Add season: to the front matter or name the season in the header.`).join(' ') };
        const [stored] = input.id === null ? [] : await rows<Pick<Episode, 'players' | 'teams' | 'flashbackSnapshots'>>(sql`
            select players, teams, flashback_snapshots as "flashbackSnapshots" from league.coachs_corner_episodes where id = ${input.id}`);
        const kept = stored?.players ?? [];
        const missing = episode.playerRefs.filter(ref => !findPlayer(kept, ref));
        const weeks = episode.flashbackWeeks.filter(week => week.cuts > 0 && !stored?.flashbackSnapshots?.[week.key]);
        // Resolve before the write. A failed stats or team lookup must leave the live episode
        // intact; optional NHL headshots fall back to Fantrax portraits.
        const [added, teams, copies] = await Promise.all([
            missing.length ? getPlayerSnapshot(episode.statsSeason, missing) : null,
            stored?.teams ?? loadStudioTeams(),
            Promise.all(weeks.map(week => copyFlashbackWeek(week, input.id))),
        ]);
        const unfound = weeks.filter((_, i) => !copies[i]);
        if (unfound.length) return { error: unfound.map(week => `Line ${week.line}: ${week.header} copies from ${week.key}, but no other episode is published as that week.`).join(' ') };
        const flashbacks: FlashbackSnapshots = { ...stored?.flashbackSnapshots, ...Object.fromEntries(weeks.map((week, i) => [week.key, copies[i]!])) };
        // a team cue is checked against the team snapshot it will show, so a stale editor tab can't publish an unknown team;
        // a flashback's against its week's, unless that week has none
        const teamErrors = [...teamDiagnostics(teams, episode.teamRefs), ...episode.flashbackWeeks.flatMap(week => {
            const aired = flashbacks[week.key]?.teams;
            return aired ? teamDiagnostics(aired, week.teamRefs) : [];
        })].sort((a, b) => a.line - b.line);
        if (teamErrors.length) return { error: teamErrors.map(d => `Line ${d.line}: ${d.message}`).join(' ') };
        // a namesake cited by bare name is never published by guess
        const ambiguous = added?.diagnostics.filter(d => d.kind === 'ambiguous') ?? [];
        if (ambiguous.length) return { error: ambiguous.map(d => snapshotMessage(d, episode.statsSeason).message).join(' ') };
        snapshot = JSON.stringify([...kept, ...added?.players ?? []]);
        teamSnapshot = JSON.stringify(teams);
        flashbackSnapshots = Object.keys(flashbacks).length ? JSON.stringify(flashbacks) : null;
        notices = staticFlashbackNotices(episode.timeline.monitor, flashbacks);
    }
    try {
        const [row] = input.id !== null ? await rows<EpisodeWrite>(sql`
            with previous as materialized (
                select id, slug, published_at from league.coachs_corner_episodes where id = ${input.id} for update
            ), changed as (
                update league.coachs_corner_episodes e
                set slug = ${slug}, title = ${title}, season = ${season}, week = ${week}, script = ${input.script},
                    duration_ms = ${summary.runtime}, updated_at = now(),
                    players = case when ${publish} then ${snapshot}::jsonb else e.players end,
                    teams = case when ${publish} then ${teamSnapshot}::jsonb else e.teams end,
                    flashback_snapshots = case when ${publish} then ${flashbackSnapshots}::jsonb else e.flashback_snapshots end,
                    -- an edit keeps the original air date, so a fixed-up old episode never jumps ahead of the latest
                    published_at = case when ${publish} then coalesce(p.published_at, now()) else null end
                from previous p where e.id = p.id and (${publish} or p.published_at is null)
                returning e.id, e.slug, p.slug as "oldSlug", (${publish} or p.published_at is not null) as "publicChanged"
            ) select * from changed`)
            : await rows<EpisodeWrite>(sql`
                insert into league.coachs_corner_episodes (slug, title, season, week, script, duration_ms, players, teams, flashback_snapshots, published_at)
                values (${slug}, ${title}, ${season}, ${week}, ${input.script}, ${summary.runtime}, ${snapshot}::jsonb, ${teamSnapshot}::jsonb, ${flashbackSnapshots}::jsonb,
                    case when ${publish} then now() else null end)
                returning id, slug, null::text as "oldSlug", ${publish}::boolean as "publicChanged"`);
        // The condition lives in the UPDATE, not a separate check: a stale editor
        // cannot save a draft over an episode another tab just published.
        return row ? { ...row, notices } : { error: 'This episode is published or no longer exists. Reload it and use “Update published episode” to change a live episode.' };
    } catch (error) {
        const violation = uniqueViolation(error);
        if (violation?.constraint === PUBLISHED_WEEK) {
            const holder = await publishedAs(season, week, input.id);
            const named = holder ? `“${holder.title}” (${holder.slug})` : 'Another episode';
            return { error: `${named} is already published as ${season} week ${week}. Unpublish it or change this episode’s week first.` };
        }
        if (violation) return { error: `Another episode already uses the slug “${slug}”.` };
        throw error;
    }
}

// There is deliberately no publish-by-ID shortcut: publishing must validate the
// submitted script and capture its player and team snapshots through saveEpisodeRecord.
export async function unpublishEpisodeRecord(id: number): Promise<EpisodeWrite | undefined> {
    const [row] = await rows<EpisodeWrite>(sql`
        update league.coachs_corner_episodes set published_at = null, updated_at = now()
        where id = ${id} and published_at is not null
        returning id, slug, slug as "oldSlug", true as "publicChanged"`);
    return row;
}

export async function deleteEpisodeRecord(id: number): Promise<EpisodeWrite | undefined> {
    const [row] = await rows<EpisodeWrite>(sql`
        delete from league.coachs_corner_episodes where id = ${id}
        returning id, slug, slug as "oldSlug", published_at is not null as "publicChanged"`);
    return row;
}

type SummaryField = 'title' | 'season' | 'week' | 'runtime';
export interface SummaryDrift {
    id: number;
    slug: string;
    fields: { field: SummaryField; stored: string | number | null; compiled: string | number | null }[];
}

// The stored title, season, week and runtime are a cache of the episode module's summary for the
// listing surfaces. A compiler change makes them stale; this recompiles every stored script and
// reports (and with `fix`, rewrites) only the rows that drifted. The player and team snapshots and first air
// date are never touched, and neither is updated_at: this repairs a cache, it isn't an edit.
export async function verifyEpisodeSummaries({ fix = false } = {}): Promise<SummaryDrift[]> {
    const stored = await rows<{ id: number; slug: string; script: string } & Record<SummaryField, string | number | null>>(sql`
        select id, slug, script, title, season, week, duration_ms as runtime from league.coachs_corner_episodes order by id`);
    const drifts: SummaryDrift[] = [];
    for (const row of stored) {
        const { summary } = episodeFrom(row.script);
        const compiled: Record<SummaryField, string | number | null> = { title: summary.title, season: summary.season, week: summary.week, runtime: summary.runtime };
        const fields = (['title', 'season', 'week', 'runtime'] as const)
            .filter(field => row[field] !== compiled[field])
            .map(field => ({ field, stored: row[field], compiled: compiled[field] }));
        if (!fields.length) continue;
        drifts.push({ id: row.id, slug: row.slug, fields });
        if (fix) await rows(sql`update league.coachs_corner_episodes
            set title = ${summary.title}, season = ${summary.season}, week = ${summary.week}, duration_ms = ${summary.runtime}
            where id = ${row.id}`);
    }
    return drifts;
}
