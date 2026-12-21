// Fantrax's website skater table: every NHL skater's regular-season games played and totals, season to date, read
// page by page with the position table's checks (position-table.ts) and each played skater's skater categories
// (lib/records/player-stats.ts) checked complete. The season sync reads the live season's games played and skater
// categories from it, and the record book's category export (scripts/export-record-player-stats.ts) and the
// games-played export (scripts/export-games-played.ts) read 2019–2026's.
import { eachCategory, PLAYER_STATS, type PlayerCategories } from '../records/player-stats';
import type { Fetcher } from './leaders';
import { cellCount, loadPositionTable, type PositionPage } from './position-table';

/** each skater on the page, with their skater categories when they have played, or a rejection when the page lacks a category column or a played skater's total */
function pageSkaters(page: PositionPage): TableSkater[] {
    const columns = eachCategory(category => page.columns.indexOf(PLAYER_STATS.find(stat => stat.id === category)!.column));
    if (Object.values(columns).some(index => index < 0)) throw new Error(`Missing stat columns for ${page.seasonName}`);
    return page.rows.map(({ id, gamesPlayed, cells }) => {
        if (gamesPlayed <= 0) return { id, gamesPlayed, categories: null };
        const totals = eachCategory(category => cellCount(cells[columns[category]]?.content, 'player category total'));
        if (Object.values(totals).some(value => value === null)) throw new Error(`Incomplete categories for ${id}, ${page.seasonName}`);
        return { id, gamesPlayed, categories: totals as PlayerCategories };
    });
}

export interface TableSkater {
    /** bare Fantrax player ID */
    id: string;
    /** the NHL regular-season games the skater has appeared in (GLOSSARY.md), 0 for none */
    gamesPlayed: number;
    /** goals, assists, shots, hits and blocks, or null for a skater with no games played */
    categories: PlayerCategories | null;
}

export interface SkaterTable {
    /** the Fantrax code of the season the table is for */
    seasonCode: string;
    /** every skater in the table, in its order */
    skaters: TableSkater[];
}

export async function loadSkaterTable(leagueId: string, seasonYear: number, options: {
    fetcher?: Fetcher;
    /** each page's raw response, as Fantrax sent it */
    onPage?: (raw: unknown, page: number) => unknown;
} = {}): Promise<SkaterTable> {
    const { seasonCode, rows } = await loadPositionTable(leagueId, seasonYear, 'HOCKEY_SKATING', pageSkaters, options);
    return { seasonCode, skaters: rows };
}
