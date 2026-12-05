import assert from 'node:assert/strict';
import test from 'node:test';
import { LAPELS } from './cast';
import { episodeFrom } from './episode';
import { GRAPHIC_TYPES } from './script';
import { FLASHBACK_EXAMPLE, FX_REFERENCE, GRAPHIC_REFERENCE } from './script-reference';

const head = '---\ntitle: Reference\n---\n';

test('the fx: reference lists every effect at its default length, each one a cue the parser accepts', () => {
    assert.deepEqual(FX_REFERENCE.map(e => [e.effect, e.length]), [['happy', '4.5s'], ['shocked', '800ms']]);
    for (const { example } of FX_REFERENCE) {
        assert.deepEqual(episodeFrom(`${head}[${example}]\nDON: Good.`).diagnostics, [], example);
    }
});

test('every lapel the reference offers is one the front matter accepts', () => {
    assert.deepEqual(LAPELS, ['poppy']);
    for (const lapel of LAPELS) {
        assert.deepEqual(episodeFrom(`---\ntitle: Reference\nlapel: ${lapel}\n---\nDON: Good.`).diagnostics, [], lapel);
    }
});

test('the monitor reference gives a working example of every graphic the parser accepts, final scores included', () => {
    const parsed = GRAPHIC_REFERENCE.map(example => {
        const episode = episodeFrom(`${head}>> ${example}\nRON: Hi.`);
        assert.deepEqual(episode.diagnostics, [], example);
        return episode.timeline.monitor[0].value;
    });
    assert.deepEqual([...new Set(parsed.map(g => g.type))].sort(), [...GRAPHIC_TYPES].sort());
    assert.ok(parsed.some(g => g.type === 'matchup' && g.status === 'final'));
});

test('the flashback example parses cleanly in an episode a few weeks later', () => {
    assert.deepEqual(episodeFrom(`---
title: Reference
season: 2027
week: 6
---
DON: Now.

${FLASHBACK_EXAMPLE}

RON: Back.`).diagnostics, []);
});
