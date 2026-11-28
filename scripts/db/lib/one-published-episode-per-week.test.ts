import assert from 'node:assert/strict';
import test, { type TestContext } from 'node:test';
import { disposableLeague } from '../../../lib/testing/disposable-league';

// The migration that lets only one published Coach's Corner episode hold a season and week
// (docs/adr/0013-episodes-keep-the-snapshots-they-aired-with.md), run on episodes stored before it.

const league = (t: TestContext, episodes: string) => disposableLeague(t, { migrateThrough: '0034', seed: `
    INSERT INTO league.coachs_corner_episodes (slug, title, season, week, script, duration_ms, published_at) VALUES ${episodes};
` });
const episode = (slug: string, week: number, published: boolean) =>
    `('${slug}', '${slug}', 2027, ${week}, '', 1000, ${published ? 'now()' : 'null'})`;

test('the migration stops and changes nothing when two published episodes share a season and week', async (t) => {
    const { client, migrateRest } = await league(t, [episode('week-4-recap', 4, true), episode('week-4-again', 4, true), episode('week-5-recap', 5, true)].join(', '));
    const snapshot = async () => (await client.query('select slug, season, week, published_at from league.coachs_corner_episodes order by slug')).rows;
    const before = await snapshot();
    await assert.rejects(migrateRest('0035'), /2027 week 4 \(week-4-again, week-4-recap\)\. Nothing was changed/);
    assert.deepEqual(await snapshot(), before);
    // no index was made: another published episode can still take a week
    await client.query(`insert into league.coachs_corner_episodes (slug, title, season, week, script, duration_ms, published_at) values ('week-5-again', 'x', 2027, 5, '', 1000, now())`);
});

test('the migration lets drafts share a week with each other and with a published episode', async (t) => {
    const { client, migrateRest } = await league(t, [episode('week-4-recap', 4, true), episode('week-4-draft', 4, false), episode('week-4-redraft', 4, false)].join(', '));
    await migrateRest('0035');
    await assert.rejects(client.query(`update league.coachs_corner_episodes set published_at = now() where slug = 'week-4-draft'`), /duplicate key/);
});
