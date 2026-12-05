import assert from 'node:assert/strict';
import test from 'node:test';
import { AUDIO_PREVIEW_SCRIPT } from './audio-preview';
import { episodeFrom } from './episode';
import { frameAt } from './timeline';

test('a desk-pound is a silent pose: Don’s mouth stays shut and no thud plays', () => {
    const { timeline: tl, audioCues: cues } = episodeFrom('---\ntitle: Desk contact\n---\nRON (deadpan): You did.\n[don: pound-ready, 220ms]\n[don: pound, sfx: desk-pound, 480ms]\nDON (point): I looked at the rest!');
    const contact = cues.find(cue => cue.id === 'desk-pound')!.t;
    assert.equal(frameAt(tl, contact - 1).hosts.don.open, false);
    assert.equal(frameAt(tl, contact + 300).hosts.don.gesture, 'pound');
    assert.equal(frameAt(tl, contact + 300).hosts.don.open, false);
    assert.equal(cues.filter(cue => cue.id === 'thud').length, 0);
});

test('the short comparison includes both speakers, a yell and one timed tie adjustment', () => {
    const episode = episodeFrom(AUDIO_PREVIEW_SCRIPT);
    assert.deepEqual(episode.diagnostics, []);
    const { timeline: tl, audioCues: cues } = episode;
    assert.ok(tl.showEnd > 30000 && tl.showEnd < 45000);
    for (const who of ['don', 'ron'] as const) {
        const voice = cues.filter(cue => cue.id === who);
        assert.equal(voice.length, tl.flaps[who].length);
        assert.ok(voice.every(cue => cue.voice && cue.voice.duration > 0));
    }
    assert.ok(cues.some(cue => cue.voice?.delivery === 'yell'));
    const ties = cues.filter(cue => cue.id === 'tie');
    assert.equal(ties.length, 1);
    assert.equal(ties[0].t, tl.gestures.don.find(cue => cue.value === 'tie')!.t);
    assert.deepEqual(episodeFrom(AUDIO_PREVIEW_SCRIPT).audioCues, cues);
});

test('word accents, phrase endings and interruptions follow the script, including real pauses', () => {
    const { timeline: tl, audioCues } = episodeFrom('RON: Saturday, really?\nDON: I thought--\nRON: No.\nDON: But--\n[1s]\nRON: Anyway.');
    const voices = audioCues.filter(cue => cue.voice);
    for (const line of tl.lines) {
        const spoken = voices.filter(cue => cue.id === line.speaker && cue.t >= line.t0 && cue.t < line.t1);
        assert.equal(spoken.filter(cue => cue.voice!.wordStart).length, line.words.length);
        assert.equal(spoken.at(-1)!.voice!.cutoff, line.cutoff);
    }
    const firstLine = voices.filter(cue => cue.t < tl.lines[0].t1);
    assert.equal(firstLine.filter(cue => cue.voice!.phraseEnd).length, 2);
    assert.equal(firstLine.find(cue => cue.voice!.phraseEnd)!.voice!.question, false);
    assert.equal(firstLine.at(-1)!.voice!.question, true);
    assert.equal(voices.find(cue => cue.t === tl.lines[2].t0)!.voice!.interrupting, true);
    assert.equal(voices.find(cue => cue.t === tl.lines[4].t0)!.voice!.interrupting, false);
});
