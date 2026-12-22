import { sql } from 'drizzle-orm';
import { cached, rows } from '../data/db';
import { leagueTags } from '../data/cache-tags';
import { getFranchiseCards, getSeasonArchive } from '../data/league';
import { winners } from '../data/award-archive';
import { STORED_AWARDS, catalogueAward } from '../awards';
import { fantraxLeagueUrl } from '../fantrax/config';
import { fantraxLeagueIdOf, getLiveSeason } from '../fantrax/live-season';
import regularSeason from '../rivalries/regular-season-history.json';
import periods from './periods.json';
import playerCategories from './player-category-history.json';
import playerPortraits from './player-portraits.json';
import type { PlayerCategories } from './player-stats';
import type { RecordFilter } from './filter';
import { storedRegularSeasonGames, storedWeeks } from '../data/regular-season-games';
import { buildChases, buildRecords, HISTORY_THROUGH, matchupFormat, matchupFormats, defaultMatchupFormat, type Award, type PlayerSeason, type TeamSeason, type RecordSource } from './model';

// Games, weeks and skater categories for 2026 and earlier are checked in; the season sync stores later seasons'.

// Keep checked-in history outside the data cache. Combining it with all player
// rows exceeds Next's 2 MB entry limit and silently repeats the database reads.
const getRecordArchive = cached(async () => {
    const [teams, players, seasons, games, weeks] = await Promise.all([
        getFranchiseCards(),
        // A stored player season's category totals, each only when it is not null; none when all of them are.
        rows<PlayerSeason & { stats: Partial<PlayerCategories> | null }>(sql`select p.id, p.name, ps.season_year as year, ps.fpts::float8 as points, ps.positions,
                nullif(jsonb_strip_nulls(jsonb_build_object('goals', ps.goals, 'assists', ps.assists, 'shots', ps.shots, 'hits', ps.hits, 'blocks', ps.blocks)), '{}') as stats
            from league.player_seasons ps join league.players p on p.id = ps.player_id order by ps.season_year`),
        rows<TeamSeason>(sql`select t.franchise_id as team, st.name, t.season_year as year, t.wins, t.losses, t.ties, t.fpts_for::float8 as points, st.logo, st.abbreviation
            from league.team_seasons t join league.season_teams st on st.team_season_id = t.id`),
        storedRegularSeasonGames(),
        storedWeeks(),
    ]);
    return { teams, players, seasons, storedGames: games, storedWeeks: weeks };
}, 'records-archive-v6', [leagueTags.records]);

/** every individual award's winners, the award archive's, under the award's catalogue ID, in catalogue order */
async function individualAwards(): Promise<Award[]> {
    const wins = await Promise.all(STORED_AWARDS.map(async award => (await winners(award)).map(win =>
        ({ player: win.PlayerID, name: win.Winner, award: award.id, year: win.Year, team: win.TeamID }))));
    return wins.flat();
}

const categories = new Map(playerCategories.players.map(p => [`${p.id}:${p.year}`, p]));
const historyGames = regularSeason.games.map(g => ({ ...g, stage: 'regular' as const }));
export async function getRecordSource(): Promise<RecordSource> {
    // Only the season archive decides which seasons are published (lib/seasons.ts), and only the award archive who won
    // the Prime Minister's Trophy and each individual award.
    const [{ storedGames, storedWeeks: weeks, ...archive }, seasons, primeMinisters, awards] = await Promise.all([
        getRecordArchive(), getSeasonArchive(), winners(catalogueAward('prime-minister')), individualAwards(),
    ]);
    const published = [...seasons.published].reverse(); // oldest first
    return { ...archive, awards, published: published.map(season => season.year),
        primeMinisters: primeMinisters.flatMap(win => win.TeamID === null ? [] : [{ team: win.TeamID, year: win.Year }]),
        competitions: published.filter(season => season.playoffStatus === 'complete').map(season => season.year), players: archive.players.map(p => ({ ...p, stats: p.year > HISTORY_THROUGH ? p.stats ?? undefined : categories.get(`${p.id}:${p.year}`) })),
        games: [...historyGames, ...storedGames], periods: [...periods, ...weeks] };
}

/**
 * A regular-season game's page: a history game by its negative id, a stored game by its `matchups` row id. None for
 * any other id, a playoff game's included, or a game whose week has no matchup format.
 */
export async function getRecordGame(id: string) {
    const source = await getRecordSource();
    const game = source.games.find(g => String(g.id) === id);
    if (!game || game.stage !== 'regular') return null;
    const week = source.periods.find(p => p.year === game.year && p.period === game.round);
    const format = week ? matchupFormat(week) : null;
    return format ? { source, game, week, format } : null;
}

/** the rankings under a filter, with the filter they answer: its matchup format is the default one where it names none */
function recordsUnder(source: RecordSource, filter: RecordFilter) {
    const formats = matchupFormats(source);
    const requestedFormat = filter.format?.startsWith('2019:') ? 'weekly' : filter.format;
    const format = formats.find(f => f.id === requestedFormat)?.id ?? defaultMatchupFormat(source);
    const portraits: Record<string, string> = playerPortraits;
    const records = buildRecords(source, { ...filter, format }).map(record => ({ ...record, entries: record.entries.map(entry => ({
        ...entry, portrait: entry.href.startsWith('/player/') ? portraits[entry.href.slice('/player/'.length)] : undefined,
    })) }));
    return { ...filter, format, records };
}

export async function getRecords(filter: RecordFilter) {
    return recordsUnder(await getRecordSource(), filter);
}

/** the unfiltered record book, with the live season's chases */
export async function getRecordBook() {
    const [source, result] = await Promise.all([getRecordSource(), getLiveSeason({ now: Date.now() })]);
    const live = result.status === 'available' ? result.value : null;
    const stats = live?.rosterStats.status === 'available' ? live.rosterStats.value : null;
    return { ...recordsUnder(source, {}), teams: source.teams, chases: buildChases(source, live, stats),
        formats: matchupFormats(source), through: Math.max(...source.seasons.map(s => s.year)), liveYear: live?.seasonYear ?? null,
        updated: stats ? [stats.fetchedAt, live!.fetchedAt].sort()[0] : live?.fetchedAt ?? null, playerStatsAvailable: stats !== null, seasonUrl: fantraxLeagueUrl(fantraxLeagueIdOf(result)) };
}
