import assert from 'node:assert/strict';
import test from 'node:test';
import manifest from '../../assets/coachs-corner/robots-v2/manifest.json';
import media from './media.json';
import { actionInWardrobeOf, actionsOf, allArt, artFor, CAST, CHARACTERS, lapelFor, resolveGesture, WARDROBES, wardrobesOf } from './cast';

// ADR 0002: the art manifest is a catalog runtime code never reads, so cast and the manifest
// must be kept in agreement by this test instead.

test('cast’s wardrobes match the manifest’s, host by host', () => {
    const catalog = Object.entries(manifest.wardrobes).map(([id, w]) => ({ id, host: w.character, prefix: w.gesturePrefix }));
    for (const host of CHARACTERS) {
        const listed = catalog.filter(w => w.host === host);
        // The manifest names a wardrobe only where a host has more than one; Ron is drawn in normal alone.
        const expected = listed.length ? listed : [{ id: 'normal', host, prefix: '' }];
        assert.deepEqual(WARDROBES.filter(w => w.host === host).map(w => ({ id: w.id, host: w.host, prefix: w.prefix })), expected);
    }
});

test('each host’s wardrobe prefixes are unique and only normal has none', () => {
    for (const host of CHARACTERS) {
        const prefixes = WARDROBES.filter(w => w.host === host).map(w => w.prefix);
        assert.equal(new Set(prefixes).size, prefixes.length, `${host}: a yearly wardrobe needs its own prefix`);
        assert.deepEqual(WARDROBES.filter(w => w.host === host && !w.prefix).map(w => w.id), ['normal']);
    }
});

test('cast’s mouth pairs are the manifest’s mouth pairs', () => {
    const pairs = CHARACTERS.flatMap(who => Object.values(CAST[who].gestures))
        .filter(g => g.closed && g.open && g.closed !== g.open).map(g => `${g.closed} ${g.open}`);
    assert.deepEqual(pairs.sort(), manifest.mouthPairs.map(([closed, open]) => `${closed} ${open}`).sort());
});

test('every pose cast can produce is a catalogued asset that ships', () => {
    const assets = new Map(manifest.assets.map(a => [a.id, a]));
    for (const who of CHARACTERS) for (const pose of allArt(who)) {
        assert.equal(assets.get(pose)?.character, who, `${pose} is missing from the manifest`);
        for (const size of ['', '-640']) assert.ok(`/coachs-corner/robots-v2/${pose}${size}.avif` in media, `${pose}${size} is missing from media.json`);
    }
});

test('every pose in a wardrobe is catalogued under that wardrobe', () => {
    const assets = new Map(manifest.assets.map(a => [a.id, a as { wardrobe?: string }]));
    for (const wardrobe of WARDROBES.filter(w => w.prefix)) {
        const poses = allArt(wardrobe.host).filter(pose => assets.get(pose)?.wardrobe === wardrobe.id);
        assert.equal(poses.length, manifest.wardrobes[wardrobe.id as keyof typeof manifest.wardrobes].poseCount, wardrobe.id);
    }
});

test('every delivery gesture is an action each wardrobe has', () => {
    for (const who of CHARACTERS) for (const wardrobe of wardrobesOf(who)) for (const action of Object.values(CAST[who].deliveryGestures)) {
        assert.ok(CAST[who].gestures[actionInWardrobeOf(who, action!, `${wardrobe.prefix}rest`)], `${who} ${wardrobe.id} ${action}`);
    }
    assert.throws(() => actionInWardrobeOf('don', 'moonwalk', 'rest'), /no moonwalk action/);
});

// every wardrobe besides normal, as its gesture prefix without the trailing dash
const variants = wardrobesOf('don').filter(w => w.prefix).map(w => w.prefix.slice(0, -1));

for (const variant of variants) {
    test(`${variant} covers every Don pose without changing standard or Ron gesture resolution`, () => {
        const standard = Object.keys(CAST.don.gestures).filter(id => !variants.some(prefix => id.startsWith(`${prefix}-`)));
        assert.equal(standard.length, actionsOf('don').length);
        for (const gesture of standard) {
            const alternate = `${variant}-${gesture}`;
            assert.equal(resolveGesture('don', alternate), alternate);
            assert.equal(resolveGesture('don', gesture), gesture);
            assert.equal(resolveGesture('ron', alternate), null);
            for (const mouth of ['closed', 'open'] as const) {
                assert.equal(artFor('don', alternate, { mouth }), artFor('don', gesture, { mouth }).replace('don-', `don-${variant}-`));
            }
        }
        assert.equal(allArt('don').filter(id => id.startsWith(`don-${variant}-`)).length, 15);
        assert.equal(resolveGesture('don', `don-${variant}-thumbs-up-talk`), `${variant}-thumbs`);
        assert.equal(resolveGesture('don', `${variant}-default`), `${variant}-rest`);
        assert.equal(resolveGesture('don', `${variant}-desk-pound-ready`), `${variant}-pound-ready`);
        assert.equal(resolveGesture('don', `${variant}-missing`), null);
    });
}

test('open-mouth poses use the same lapel spot as their closed pose (including HeroStudio point-talk)', () => {
    for (const who of CHARACTERS) for (const wardrobe of wardrobesOf(who)) for (const action of actionsOf(who)) {
        const closed = artFor(who, action, { wardrobe: wardrobe.id, mouth: 'closed' });
        const open = artFor(who, action, { wardrobe: wardrobe.id, mouth: 'open' });
        assert.deepEqual(lapelFor(who, open), lapelFor(who, closed), `${who}/${wardrobe.id}/${action}`);
    }
    assert.deepEqual(lapelFor('don', artFor('don', 'point', { wardrobe: 'remembrance-2026', mouth: 'open' })), [777, 665, 0.85]);
});
