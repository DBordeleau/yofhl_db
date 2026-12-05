import assert from 'node:assert/strict';
import test from 'node:test';
import { artFor, gestureAfter, resolveGesture, wardrobesOf } from './cast';
import { episodeFrom } from './episode';
import { frameAt, frameSignature } from './timeline';

const head = '---\ntitle: Wardrobe artwork check\n---\n';
// every wardrobe besides normal, as its gesture prefix without the trailing dash
const variants = wardrobesOf('don').filter(w => w.prefix).map(w => w.prefix.slice(0, -1));

test('ordinary dialogue and default aliases keep the original normal suit', () => {
    for (const alias of ['rest', 'default', 'normal', 'idle', 'talk', 'don-default']) {
        const gesture = resolveGesture('don', alias);
        assert.equal(gesture, 'rest');
        assert.equal(artFor('don', gesture!, { mouth: 'closed' }), 'don-default');
        assert.equal(artFor('don', gesture!, { mouth: 'open' }), 'don-talk');
    }
    const episode = episodeFrom(head + `DON: Plain.\nDON (yell): Loud!\nDON: Quiet {yell: then loud!}`);
    assert.deepEqual(episode.diagnostics, []);
    const tl = episode.timeline;
    assert.equal(frameAt(tl, tl.lines[0].t0).hosts.don.gesture, 'rest');
    assert.equal(frameAt(tl, tl.lines[1].t0).hosts.don.gesture, 'angry');
    assert.equal(frameAt(tl, tl.lines[2].words[1].t).hosts.don.gesture, 'angry');
    assert.equal(artFor('don', 'angry', { mouth: 'open' }), 'don-angry-talk');
});

for (const variant of variants) {
    test(`lines naming no gesture keep ${variant} after a stage cue`, () => {
        const episode = episodeFrom(head + `[don: ${variant}-rest]\nDON: Same suit.\nDON (yell): Same suit!\nDON: Still {yell: the same suit!}`);
        assert.deepEqual(episode.diagnostics, []);
        const tl = episode.timeline;
        assert.equal(frameAt(tl, tl.lines[0].t0).hosts.don.gesture, `${variant}-rest`);
        assert.equal(frameAt(tl, tl.lines[1].t0).hosts.don.gesture, `${variant}-angry`);
        assert.equal(frameAt(tl, tl.lines[2].words[0].t).hosts.don.gesture, `${variant}-rest`);
        assert.equal(frameAt(tl, tl.lines[2].words[1].t).hosts.don.gesture, `${variant}-angry`);
    });

    test(`a plain line after a ${variant} line keeps the wardrobe, and an unprefixed gesture returns to normal`, () => {
        const episode = episodeFrom(head + `DON (${variant}-point): A change of suit.\nDON: Same suit.\nDON (point): Back to normal.\nDON: Still normal.\nDON (yell): Normal and loud!`);
        assert.deepEqual(episode.diagnostics, []);
        const tl = episode.timeline;
        assert.equal(frameAt(tl, tl.lines[0].t0).hosts.don.gesture, `${variant}-point`);
        assert.equal(frameAt(tl, tl.lines[1].t0).hosts.don.gesture, `${variant}-rest`);
        assert.equal(frameAt(tl, tl.lines[2].t0).hosts.don.gesture, 'point');
        assert.equal(frameAt(tl, tl.lines[3].t0).hosts.don.gesture, 'rest');
        assert.equal(frameAt(tl, tl.lines[4].t0).hosts.don.gesture, 'angry');
    });
}

test('Ron keeps his delivery defaults while Don wears another wardrobe', () => {
    const episode = episodeFrom(head + `[don: remembrance-rest]\nRON: Hm.\nRON (deadpan): Sure.`);
    assert.deepEqual(episode.diagnostics, []);
    const tl = episode.timeline;
    assert.equal(frameAt(tl, tl.lines[0].t0).hosts.ron.gesture, 'rest');
    assert.equal(frameAt(tl, tl.lines[1].t0).hosts.ron.gesture, 'skeptical');
});

for (const variant of variants) {
    test(`${variant} expressions return to matching rest and closed poses hold their outfit`, () => {
        for (const gesture of ['angry', 'surprised', 'lean']) {
            assert.equal(gestureAfter('don', `${variant}-${gesture}`), `${variant}-rest`);
            assert.equal(gestureAfter('don', gesture), 'rest');
        }
        assert.equal(gestureAfter('don', `${variant}-point`), `${variant}-point`);
        const episode = episodeFrom(head + `[don: ${variant}-rest]\nDON (${variant}-angry, yell): What a suit!\nRON: Yes.\nDON (${variant}-thumbs, then ${variant}-stare): Thanks.`);
        assert.deepEqual(episode.diagnostics, []);
        const tl = episode.timeline;
        assert.equal(frameAt(tl, tl.lines[0].t0).hosts.don.gesture, `${variant}-angry`);
        assert.equal(frameAt(tl, tl.lines[1].t0).hosts.don.gesture, `${variant}-rest`);
        assert.equal(frameAt(tl, tl.lines[2].end).hosts.don.gesture, `${variant}-stare`);
        assert.ok(tl.art.don.every(id => id.startsWith(`don-${variant}-`)));
        assert.ok(tl.art.don.includes(`don-${variant}-thumbs-up-talk`), 'talking pairs preload both faces');
        assert.deepEqual(tl.art.ron, ['ron-default', 'ron-talk']);
    });

    test(`${variant} lean uses the automatic close-up and respects explicit camera direction`, () => {
        const automatic = episodeFrom(head + `DON (${variant}-lean): Look at me.`).timeline;
        assert.equal(frameAt(automatic, automatic.lines[0].t0).shot, 'close don');
        assert.equal(frameAt(automatic, automatic.lines[0].t1).shot, 'wide');
        const explicit = episodeFrom(head + `[cam: monitor]\nDON (${variant}-lean): Look at me.`).timeline;
        assert.equal(frameAt(explicit, explicit.lines[0].t0).shot, 'monitor');
    });

    test(`${variant} tie Foley and desk contact retain show-time behavior`, () => {
        const episode = episodeFrom(head + `[don: ${variant}-rest]\nRON: Nice suit.\n[don: ${variant}-tie, 300ms]\n[don: ${variant}-pound-ready, 220ms]\n[don: ${variant}-pound, sfx: desk-pound, 480ms]\nDON (${variant}-point): Enough.`);
        assert.deepEqual(episode.diagnostics, []);
        const { timeline: tl, audioCues: cues } = episode;
        const ties = cues.filter(cue => cue.id === 'tie');
        assert.equal(ties.length, 1);
        assert.equal(ties[0].t, tl.lines[0].end);
        const contacts = cues.filter(cue => cue.id === 'desk-pound');
        assert.equal(contacts.length, 1);
        const contact = contacts[0].t;
        assert.equal(frameAt(tl, contact - 1).hosts.don.gesture, `${variant}-pound-ready`);
        assert.equal(frameAt(tl, contact).hosts.don.gesture, `${variant}-pound`);
        assert.equal(frameAt(tl, contact - 100).hosts.don.gestureMs, 120, 'seeking restores anticipation');
        const signatureAt = (ms: number) => frameSignature(frameAt(tl, contact + ms));
        assert.notEqual(signatureAt(0), signatureAt(80), 'silent contact animates during playback');
        assert.notEqual(signatureAt(144), signatureAt(160), 'the impact clears at its final update');
        assert.equal(signatureAt(160), signatureAt(170), 'settled holds stop updating');
        const openingTie = episodeFrom(head + `[don: ${variant}-tie]\nDON (${variant}-rest): Hello.`);
        assert.equal(openingTie.audioCues.filter(cue => cue.id === 'tie').length, 0);
    });
}
