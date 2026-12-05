import assert from 'node:assert/strict';
import test from 'node:test';
import { fixtureLegacy, importedFixtureLeague } from './testing/season-import-league';

// The season statuses the import returns (and the script prints), and the admin season checklist reading
// the same ones, both run against the invented league in season-import-fixture/.

test('a clean import returns each season\'s status', async (t) => {
    const { result: { statuses } } = await importedFixtureLeague(t);

    assert.deepEqual(statuses, [{
        year: 2026,
        label: '2025–26',
        playoffStatus: 'complete',
        teams: 6,
        players: 12,
        games: 4,
        champion: 'Ashgrove Anglers',
        roster: 3,
        awards: 2,
        awardsExpected: 6, // the catalogue's stored awards (lib/awards.ts expectedAwards)
        overrides: 0,
    }]);
});

test('co-winners of one award count once', async (t) => {
    const legacy = fixtureLegacy();
    legacy.awards.push({ season: 2026, award: 'Wayne Gretzky Award', playerId: '0fx02', player: 'Ben Birch', team: 'Brimley Badgers' });
    const { result: { statuses } } = await importedFixtureLeague(t, { input: { legacy } });

    assert.equal(statuses[0].awards, 2);
});

test('the admin season checklist reads the same statuses the import returns', async (t) => {
    const { result: { statuses } } = await importedFixtureLeague(t, { league: { app: true } });
    const { getSeasonStatuses } = await import('@/lib/admin/data');

    assert.deepEqual(await getSeasonStatuses(), statuses);
});

test('the season status game count ignores regular-season games', async (t) => {
    const { client } = await importedFixtureLeague(t, { league: { app: true } });
    await client.exec(`
        insert into league.matchups (season_year, stage, round, bracket, slot, away_team_season_id, home_team_season_id, away_score, home_score)
        select 2026, 'regular', 1, 'championship', 1, min(id), max(id), 50, 60 from league.team_seasons where season_year = 2026`);
    const { getSeasonStatuses } = await import('@/lib/admin/data');

    assert.equal((await getSeasonStatuses())[0].games, 4);
});

test('the season status award count ignores rows under an ID the catalogue stores no winners under', async (t) => {
    const { client } = await importedFixtureLeague(t, { league: { app: true } });
    await client.exec(`insert into league.awards (season_year, award, player_id) values (2026, 'jagr-cup', '0fx01'), (2026, 'hart-trophy', '0fx01')`);
    const { getSeasonStatuses } = await import('@/lib/admin/data');

    assert.equal((await getSeasonStatuses())[0].awards, 2);
});
