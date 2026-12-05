import { cpSync, mkdtempSync, rmSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { TestContext } from 'node:test';
import { drizzle } from 'drizzle-orm/pglite';
import * as schema from '@/db/schema';
import { disposableLeague, type LeagueOptions } from '@/lib/testing/disposable-league';
import type { Db } from '../connect';
import type { DraftFactsLoader } from '../draft-development';
import { readGamesPlayedHistory, type GamesPlayedHistory } from '../games-played';
import { loadLeagueConfig, type LeagueConfig } from '../league-config';
import { importSeasons, readLegacySeeds, type LegacySeeds, type SeasonImportInput } from '../season-import';

// The season import seam builder: runs importSeasons over the invented league in season-import-fixture/, on a
// disposable league. Every input a test doesn't name comes from the fixture.

const FIXTURE = path.join('scripts', 'db', 'lib', 'season-import-fixture');

/** A fresh copy of the fixture's league configuration, for a test to change. */
export const fixtureConfig = (): LeagueConfig => loadLeagueConfig(path.join(FIXTURE, 'league.yml'));

/** A fresh copy of the fixture's legacy awards and championship rosters. */
export const fixtureLegacy = (): LegacySeeds =>
    readLegacySeeds(path.join(FIXTURE, 'legacy-awards.json'), path.join(FIXTURE, 'legacy-championship-rosters.json'));

/** A fresh copy of the fixture's games-played history, which covers 2025–26. */
export const fixtureGamesPlayed = (): GamesPlayedHistory => readGamesPlayedHistory(path.join(FIXTURE, 'games-played.json'));

/** Stands in for the NHL lookups, so no test reaches the network. */
const draftFacts: DraftFactsLoader = async (pick) => ({ nhlId: 9000 + pick.overall, birthDate: '2004-06-01', draftedOn: pick.draftedOn, priorNhlGames: null });

export type ImportInput = Partial<Omit<SeasonImportInput, 'db'>>;

/** Every franchise of the fixture league mapped to a 2026–27 Fantrax team. */
const EVERY_LIVE_TEAM = { fxlive0000000001: 1, fxlive0000000002: 2, fxlive0000000003: 3, fxlive0000000004: 4, fxlive0000000005: 5, fxlive0000000006: 6 };

/** The fixture's league configuration with 2026–27 started on Fantrax, its block mapping `teams`, and no CSVs for it. */
export function withLiveSeason(teams: Record<string, number> = EVERY_LIVE_TEAM): LeagueConfig {
    const config = fixtureConfig();
    config.seasons[2027] = { fantrax: { league: 'fixtureleague002', teams: { ...teams } } };
    return config;
}

/** A copy of the fixture's data folder, changed by `change`, removed when the test ends. */
export function dataCopy(t: TestContext, change: (dir: string) => void) {
    const dir = mkdtempSync(path.join(os.tmpdir(), 'season-import-'));
    t.after(() => rmSync(dir, { recursive: true, force: true }));
    cpSync(path.join(FIXTURE, 'data'), dir, { recursive: true });
    change(dir);
    return dir;
}

/** A copy of the fixture's data folder without 2025–26's season CSVs, removed when the test ends. */
export const noSeasonCsvs = (t: TestContext) => dataCopy(t, (dir) => {
    for (const file of ['Player Stats', 'Team Stats', 'Playoffs']) rmSync(path.join(dir, `2025-2026 ${file}.csv`));
});

export interface SeasonImportLeagueOptions {
    /** Options for the disposable league, such as SQL seeded before the import or the app's database. */
    league?: LeagueOptions;
    /** Inputs every run of this league uses in place of the fixture's. A run's own input overrides them. */
    input?: ImportInput;
}

/** A disposable league that `run` imports the fixture league into, as often as a test calls it. */
export async function seasonImportLeague(t: TestContext, { league = {}, input: shared = {} }: SeasonImportLeagueOptions = {}) {
    const disposable = await disposableLeague(t, league);
    const client = disposable.client;
    const db = drizzle(client, { schema });

    const run = (input: ImportInput = {}) => importSeasons({
        db: db as unknown as Db,
        config: fixtureConfig(),
        dataDir: path.join(FIXTURE, 'data'),
        seasons: [],
        legacy: fixtureLegacy(),
        gamesPlayed: fixtureGamesPlayed(),
        loadDraftFacts: draftFacts,
        ...shared,
        ...input,
    });

    const query = async <T>(sql: string) => (await client.query<T>(sql)).rows;

    // every row of every table and materialized view in the league schema, to compare before and after
    const everyRow = async () => {
        const relations = await query<{ name: string }>(
            `select c.relname as name from pg_class c join pg_namespace n on n.oid = c.relnamespace
             where n.nspname = 'league' and c.relkind in ('r', 'm') order by c.relname`,
        );
        const contents: Record<string, string[]> = {};
        for (const { name } of relations) {
            const rows = await query(`select * from league."${name}"`);
            contents[name] = rows.map((row) => JSON.stringify(row)).sort();
        }
        return contents;
    };

    return { client, db, run, query, everyRow };
}

/** The fixture league imported once. Throws when the import fails, so `result` is a successful import. */
export async function importedFixtureLeague(t: TestContext, options: SeasonImportLeagueOptions = {}) {
    const league = await seasonImportLeague(t, options);
    const result = await league.run();
    if (!result.ok) throw new Error(`The fixture import failed: ${result.errors.join('; ')}`);
    return { ...league, result };
}
