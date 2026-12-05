import assert from 'node:assert/strict';
import test from 'node:test';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { HostArtwork } from '../../components/coachs-corner/artwork';
import { actionsOf, allArt, artFor, CAST, CHARACTERS, lapelFor, wardrobesOf, type CharacterId } from './cast';
import { artUrl } from './media';

test('mouth animation keeps the same body visible and confines changes to the face', () => {
    for (const who of CHARACTERS) for (const [gesture, poses] of Object.entries(CAST[who].gestures)) {
        if (!poses.closed || !poses.open || poses.closed === poses.open) continue;
        const images = (open: boolean) => renderToStaticMarkup(createElement(HostArtwork, {
            who, gesture, open, art: allArt(who),
        })).match(/<img\b[^>]*>/g)!;
        const find = (rows: string[], pose: string) => rows.find(img => img.includes(`src="${artUrl(pose, true)}"`))!;
        const closed = images(false), speaking = images(true);
        assert.equal(find(speaking, poses.closed), find(closed, poses.closed), `${who}/${gesture}: mouth flaps must not hide or alter the body`);
        assert.match(find(speaking, poses.closed), /data-on="true"/);
        assert.match(find(speaking, poses.open), /data-on="true"/);
        assert.match(find(speaking, poses.open), /clip-path:/, 'the talking illustration must be clipped to its mouth');
        const clip = find(speaking, poses.open).match(/ellipse\((\d+)% (\d+)% at (\d+)% (\d+)%\)/)!;
        assert.ok(clip, 'use an explicit face boundary');
        const [, rx, ry, x, y] = clip.map(Number);
        assert.ok(y + ry <= 52 && y - ry >= 30 && x - rx >= 30 && x + rx <= 70,
            'the mouth overlay must stay inside the face, clear of clothes, hands and hair');
        assert.match(find(speaking, poses.open), /data-mouth="true"/);
        assert.doesNotMatch(find(closed, poses.open), /data-on="true"/);
    }
});

test('single-pose expressions still show the complete original gesture', () => {
    for (const who of CHARACTERS) for (const [gesture, poses] of Object.entries(CAST[who].gestures)) {
        if (poses.closed && poses.open && poses.closed !== poses.open) continue;
        for (const open of [false, true]) {
            const html = renderToStaticMarkup(createElement(HostArtwork, { who, gesture, open, art: allArt(who) }));
            const active = html.match(/<img\b[^>]*data-on="true"[^>]*>/g)!;
            assert.equal(active.length, 1);
            assert.ok(active[0].includes(`src="${artUrl(artFor(who, gesture, { mouth: open ? 'open' : 'closed' }), true)}"`));
            assert.doesNotMatch(active[0], /clip-path:|data-mouth/);
        }
    }
});

const poppy = (who: CharacterId, gesture: string) => renderToStaticMarkup(createElement(HostArtwork, { who, gesture, open: false, art: allArt(who), lapel: 'poppy' }))
    .match(/<svg[^>]*data-lapel[^>]*>\s*<g style="([^"]*)"/)![1];

test('the poppy sits on each pose’s lapel and hides behind Don’s mic hand', () => {
    assert.equal(poppy('don', 'rest'), 'transform:translate(840px, 665px) scale(0.85);opacity:1');
    assert.equal(poppy('don', 'point'), 'transform:translate(777px, 665px) scale(0.85);opacity:1');
    assert.equal(poppy('don', 'lean'), 'transform:translate(853px, 646px) scale(1);opacity:1');
    assert.match(poppy('don', 'mic'), /opacity:0/);
    assert.equal(poppy('ron', 'rest'), 'transform:translate(821px, 708px) scale(0.85);opacity:1');
    assert.equal(poppy('ron', 'down'), poppy('ron', 'rest'));
});

test('every wardrobe places the poppy exactly where the normal wardrobe does', () => {
    for (const who of CHARACTERS) for (const wardrobe of wardrobesOf(who)) for (const action of actionsOf(who)) {
        assert.equal(poppy(who, wardrobe.prefix + action), poppy(who, action), `${who}/${wardrobe.id}/${action}`);
    }
});

test('open-mouth poses use the same lapel spot as their closed pose (including HeroStudio point-talk)', () => {
    for (const who of CHARACTERS) for (const wardrobe of wardrobesOf(who)) for (const action of actionsOf(who)) {
        const closed = artFor(who, action, { wardrobe: wardrobe.id, mouth: 'closed' });
        const open = artFor(who, action, { wardrobe: wardrobe.id, mouth: 'open' });
        assert.deepEqual(lapelFor(who, open), lapelFor(who, closed), `${who}/${wardrobe.id}/${action}`);
    }
    assert.deepEqual(lapelFor('don', artFor('don', 'point', { wardrobe: 'remembrance-2026', mouth: 'open' })), [777, 665, 0.85]);
});
