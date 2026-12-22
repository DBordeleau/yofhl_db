import assert from 'node:assert/strict';
import test from 'node:test';
import { buildCustomRoute } from 'next/dist/lib/build-custom-route';
import nextConfig from '../next.config';

// Vercel matches afterFiles rewrites against an in-app navigation's path after it has added an RSC suffix
// (/player/003fj becomes /player/003fj.rsc). This copies the transform from modifyRewrites in
// vercel/vercel packages/next/src/server-build.ts, which edits the regex Next writes to routes-manifest.json.
// It includes the .prefetch.rsc (PPR) and .segments (client segment cache) suffixes, so turning either on stays covered.
const vercelAfterFilesRegex = (regex: string) => regex.replace(
    /\/?\(\?:\/\)\?/,
    '(?:/)?(?<rscsuff>(?:\\.prefetch)?\\.rsc|\\.segments/.+\\.segment\\.rsc)?',
);

async function notFoundRewrites() {
    const rewrites = await nextConfig.rewrites!();
    assert.ok(!Array.isArray(rewrites), 'next.config.ts returns its rewrites by phase');
    return (rewrites.afterFiles ?? [])
        .filter(rewrite => rewrite.destination === '/__not-found')
        .map(rewrite => new RegExp(vercelAfterFilesRegex(buildCustomRoute('rewrite', rewrite).regex), 'i'));
}

const rewritten = (regexes: RegExp[], path: string) => regexes.some(regex => regex.test(path));
const navigations = (path: string) => [path, `${path}.rsc`, `${path}.prefetch.rsc`];

test('a known param reaches its page on a visit and on an in-app navigation', async () => {
    const regexes = await notFoundRewrites();
    const known = [
        '/player/003fj',
        '/teams/5',
        '/season/2026',
        '/awards/Jagr_Cup',
        "/awards/Prime_Minister's_Trophy",
        '/awards/Prime_Minister%27s_Trophy',
        '/awards/Prime_Ministers_Trophy',
        '/awards/Prime_Minister’s_Trophy',
        '/awards/Prime_Minister%E2%80%99s_Trophy',
        '/coachs-corner/2027-week-6-recap',
        '/records/game/-20190100',
        '/records/game/7',
        '/records/game/1234',
    ];
    assert.deepEqual(known.flatMap(navigations).filter(path => rewritten(regexes, path)), []);
});

test('an unknown or malformed param gets the 404 on a visit and on an in-app navigation', async () => {
    const regexes = await notFoundRewrites();
    const unknown = [
        '/player/zz12086',
        '/teams/9999',
        '/season/1800',
        '/awards/Not_An_Award',
        '/coachs-corner/Not_An_Episode!',
        '/records/game/not-a-game-1',
        '/records/game/0',
        '/records/game/007',
        '/records/game/--5',
        '/records/game/1.5',
        '/records/game/12345678901',
    ];
    assert.deepEqual(unknown.flatMap(navigations).filter(path => !rewritten(regexes, path)), []);
});

test('a link preview under a known param is not rewritten', async () => {
    const regexes = await notFoundRewrites();
    const previews = ['/player/003fj/opengraph-image', '/coachs-corner/2027-week-6-recap/opengraph-image'];
    assert.deepEqual(previews.filter(path => rewritten(regexes, path)), []);
});
