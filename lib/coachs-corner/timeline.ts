import { actionInWardrobeOf, CAST, CHARACTERS, DELIVERIES, gestureAction, gestureAfter, posesFor, type CharacterId, type Lapel, type Pose, type Delivery, type Motion, type Reaction, type Shot, type Sound } from './cast';
import type { Cue, FlashbackWeekKey, Graphic, Meta, Script, Span } from './script';
import { spokenForm } from './spoken-numbers';
import { INTRO_MS, phaseAt, type Phase } from './transport';

export { INTRO_MS };

// Compiles a parsed script into an absolute-time timeline, then answers "what does the studio look
// like at time t?" as a pure function. Playback, seeking, scrubbing and the admin preview all read
// the same frames, so a show always plays identically.

const OUTRO_MS = 1800;
const LINE_GAP_MS = 180;
const MIN_SYLLABLE_MS = 80;
const MOUTH_OPEN_SHARE = 0.58;
/** show time spent going into a flashback, before its first event */
export const FLASHBACK_ENTRY_MS = 900;
/** show time spent coming back out, after its last event; softer and shorter than the way in */
export const FLASHBACK_EXIT_MS = 500;

export interface Piece { text: string; delivery: Delivery }

/** One word as the voice says it. A written word with digits is several: "1910-1911" is "nineteen-ten," then "nineteen-eleven". */
export interface Beat {
    text: string;
    t: number;
    dur: number;
    pause: number;
}

export interface Word {
    /** whitespace before the word, kept so captions read exactly as written */
    space: string;
    pieces: Piece[];
    /** reveal time */
    t: number;
    /** time spent speaking it, before any pause (a number's own inner pauses included) */
    dur: number;
    /** silence after it, from its punctuation */
    pause: number;
    delivery: Delivery;
    /** how a word with digits is said (lib/coachs-corner/spoken-numbers.ts); absent when it's said as written */
    spoken?: Beat[];
}

/** a line's words as the voice says them, so "Won it 2-0." is five: "Won", "it", "two", "and", "oh." */
export const spokenWords = (line: Line): (Beat & { delivery: Delivery })[] => line.words.flatMap(word =>
    (word.spoken ?? [{ text: word.pieces.map(piece => piece.text).join(''), t: word.t, dur: word.dur, pause: word.pause }])
        .map(beat => ({ ...beat, delivery: word.delivery })));

export interface Line {
    index: number;
    sourceLine: number;
    speaker: CharacterId;
    t0: number;
    /** last word finished */
    t1: number;
    /** next event may begin */
    end: number;
    /** ends on a dash: someone cuts in, or the speaker abandons the thought */
    cutoff: boolean;
    words: Word[];
    text: string;
    /** copied from an earlier episode and replayed inside a flashback, not this week's writing */
    flashback?: true;
}

/** A flashback in show time: the entry transition, its copied lines, then the exit transition. */
export interface FlashbackSpan {
    /** the script line of its [flashback: …] header */
    line: number;
    /** how far back, as the tag reads it after "FLASHBACK ·": "2 WEEKS AGO", "LAST SEASON"; empty when it can't be counted */
    tag: string;
    /** the entry transition starts */
    t0: number;
    /** the entry transition is over */
    entered: number;
    /** the exit transition starts */
    leaving: number;
    /** the exit transition is over and the present resumes */
    t1: number;
    /** the lapel worn from t0 to t1, null for none; absent when it's the episode's */
    lapel?: Lapel | null;
}

interface Key<T> { t: number; value: T }
export interface ReactionBeat { t: number; who: CharacterId; effect: Reaction; duration: number }
export interface ReactionFrame { effect: Reaction; elapsed: number; duration: number }

export interface Timeline {
    meta: Meta;
    duration: number;
    /** when the last line ends; the end card follows */
    showEnd: number;
    segment: number;
    lines: Line[];
    gestures: Record<CharacterId, Key<string>[]>;
    flaps: Record<CharacterId, [number, number][]>;
    voice: Record<CharacterId, { t0: number; t1: number; delivery: Delivery }[]>;
    /**
     * Each cut keeps the script line that cued it, for diagnostics. `flashbackEdge` marks the static and restore keys a flashback
     * adds, which make no TV-switch sound. A cut copied into a flashback has `flashbackWeek`, the key of the week whose flashback
     * snapshot it resolves against (FlashbackWeek), or null when its header can't say which week.
     */
    monitor: (Key<Graphic> & { line: number; flashbackEdge?: true; flashbackWeek?: FlashbackWeekKey | null })[];
    shots: Key<Shot>[];
    sounds: Key<Sound>[];
    reactions: ReactionBeat[];
    /** yell onsets: the camera punches in and the listener flinches */
    punches: { t: number; who: CharacterId }[];
    clears: number[];
    /** Absent when the script has none, so a timeline without flashbacks compiles exactly as it did before them. */
    flashbacks?: FlashbackSpan[];
    /** every distinct pose each host shows, for preloading and mounting */
    art: Record<CharacterId, Pose[]>;
}

const PUNCTUATION_MS: Record<string, number> = { ',': 110, ';': 170, ':': 170, '.': 245, '!': 245, '?': 280, '…': 470, '—': 135 };

/** a spoken word's syllables: vowel groups, so digits must be spelled out by spokenForm first */
const syllables = (word: string) => {
    const w = word.toLowerCase().replace(/[^a-z0-9]/g, '');
    if (!w) return 1;
    const groups = w.replace(/e$/, '').match(/[aeiouy]+/g);
    return Math.max(1, Math.min(6, groups?.length ?? 1));
};

const trailingMark = (text: string) => {
    const bare = text.replace(/[”’"')\]]+$/, '');
    return bare.slice(-1);
};

const endsCut = (text: string) => /[—]\s*[”’"]?\s*$/.test(text);

export function compile(script: Script): Timeline {
    const { meta, events } = script;
    const gestures = Object.fromEntries(CHARACTERS.map(c => [c, [] as Key<string>[]])) as Timeline['gestures'];
    const flaps = Object.fromEntries(CHARACTERS.map(c => [c, [] as [number, number][]])) as Timeline['flaps'];
    const voice = Object.fromEntries(CHARACTERS.map(c => [c, [] as Timeline['voice'][CharacterId]])) as Timeline['voice'];
    const monitor: Timeline['monitor'] = [];
    const shots: Key<Shot>[] = [{ t: 0, value: 'auto' }];
    const sounds: Key<Sound>[] = [];
    const reactions: ReactionBeat[] = [];
    const punches: Timeline['punches'] = [];
    const clears: number[] = [];
    const lines: Line[] = [];
    const rest = Object.fromEntries(CHARACTERS.map(c => [c, 'rest'])) as Record<CharacterId, string>;
    const setGesture = (who: CharacterId, gesture: string, t: number) => {
        const track = gestures[who];
        if (track.length && track[track.length - 1].t === t) {
            track[track.length - 1].value = gesture;
            if (track.length > 1 && track[track.length - 2].value === gesture) track.pop();
        } else if (track[track.length - 1]?.value !== gesture) track.push({ t, value: gesture });
    };

    // cues ahead of the first line set the opening picture
    let first = events.findIndex(e => e.kind === 'line' || e.cues.some(c => c.type === 'pause' || c.type === 'reaction'));
    if (first < 0) first = events.length;
    // a flashback is played, never part of the opening picture
    first = Math.min(first, script.flashbacks[0]?.from ?? first);
    let monitorSet = false;
    for (const e of events.slice(0, first)) {
        if (e.kind !== 'stage') continue;
        for (const cue of e.cues) {
            if (cue.type === 'pose') rest[cue.who] = cue.gesture;
            else if (cue.type === 'monitor') { monitor.push({ t: 0, value: cue.graphic, line: e.line }); monitorSet = true; }
            else if (cue.type === 'cam') shots.push({ t: 0, value: cue.shot });
        }
    }
    if (!monitorSet) monitor.push({ t: 0, value: { type: 'title', title: meta.title, sub: meta.week ? `Week ${meta.week}` : undefined }, line: 1 });
    for (const c of CHARACTERS) setGesture(c, rest[c], 0);

    let t = INTRO_MS;
    const applyCue = (cue: Cue, line: number, speaker?: CharacterId): string | undefined => {
        switch (cue.type) {
            case 'pause': t += cue.ms; break;
            case 'reaction': reactions.push({ t, who: cue.who, effect: cue.effect, duration: cue.duration }); break;
            case 'pose':
                if (cue.who === speaker) return cue.gesture;
                rest[cue.who] = cue.gesture;
                setGesture(cue.who, cue.gesture, t);
                break;
            case 'cam': shots.push({ t, value: cue.shot }); break;
            case 'sfx': sounds.push({ t, value: cue.sound }); break;
            // a copied cut shows its own week's graphic, never this week's
            case 'monitor': monitor.push({ t, value: cue.graphic, line, ...(inFlashback ? { flashbackWeek: inFlashback.week } : {}) }); break;
            case 'clear': clears.push(t); break;
        }
        return undefined;
    };

    // Each flashback's edges, in show order: a block is entered before its first event and left after its last.
    const flashbacks: FlashbackSpan[] = [];
    const edges = script.flashbacks.flatMap(block => [{ at: block.from, block, entering: true }, { at: block.to, block, entering: false }]);
    let nextEdge = 0;
    let inFlashback: Script['flashbacks'][number] | null = null;
    /** the present as a flashback starts, which its end puts back */
    let present = { monitor: monitor[0], shot: shots[0].value, rest: { ...rest } };
    const crossEdgesBefore = (index: number) => {
        for (; nextEdge < edges.length && edges[nextEdge].at <= index; nextEdge++) {
            const { block, entering } = edges[nextEdge];
            // plates clear as each transition begins, so the present and the past never share the screen
            clears.push(t);
            if (entering) {
                flashbacks.push({
                    line: block.line, tag: block.tag, t0: t, entered: t + FLASHBACK_ENTRY_MS, leaving: 0, t1: 0,
                    ...(block.lapel !== undefined ? { lapel: block.lapel } : {}),
                });
                present = { monitor: monitor[monitor.length - 1], shot: shots[shots.length - 1].value, rest: { ...rest } };
                // Don enters in the header's pose, so lines naming no gesture are worn in its wardrobe
                if (block.don) { rest.don = block.don; setGesture('don', block.don, t); }
                monitor.push({ t, value: { type: 'static' }, line: block.line, flashbackEdge: true });
                t += FLASHBACK_ENTRY_MS;
            } else {
                const span = flashbacks[flashbacks.length - 1];
                span.leaving = t;
                t += FLASHBACK_EXIT_MS;
                span.t1 = t;
                // the present resumes exactly as it was left
                monitor.push({ t, value: present.monitor.value, line: present.monitor.line, flashbackEdge: true });
                shots.push({ t, value: present.shot });
                for (const c of CHARACTERS) { rest[c] = present.rest[c]; setGesture(c, rest[c], t); }
            }
            inFlashback = entering ? block : null;
        }
    };

    for (let index = first; index < events.length; index++) {
        crossEdgesBefore(index);
        const event = events[index];
        if (event.kind === 'stage') {
            for (const cue of event.cues) applyCue(cue, event.line);
            continue;
        }

        const who = event.speaker;
        const t0 = t;
        const words: Word[] = [];
        let inlineGesture: string | undefined;
        // a line or span naming no gesture keeps the wardrobe the host is holding as the line starts
        const held = rest[who];
        let lastGesture = held;
        let pendingSpace = '';
        let lastDelivery: Delivery | null = null;

        const speak = (text: string, span: Span) => {
            const delivery = span.delivery ?? event.style.delivery ?? 'normal';
            const style = DELIVERIES[delivery];
            const rate = span.wpm ?? event.style.wpm ?? meta.pace * style.speed * (span.speed ?? 1) * (event.style.speed ?? 1);
            const slot = 60000 / rate;
            const gesture = span.gesture ?? inlineGesture ?? event.style.gesture
                ?? actionInWardrobeOf(who, CAST[who].deliveryGestures[delivery] ?? 'rest', held);

            for (const token of text.split(/(\s+)/)) {
                if (!token) continue;
                if (/^\s+$/.test(token)) { pendingSpace = ' '; continue; }
                // punctuation glued to the previous span (!!NOW!!,) joins that word
                const prev = words[words.length - 1];
                if (!pendingSpace && prev) {
                    prev.pieces.push({ text: token, delivery });
                    const extra = PUNCTUATION_MS[trailingMark(token)] ?? 0;
                    if (extra > prev.pause) { t += extra - prev.pause; prev.pause = extra; }
                    const lastBeat = prev.spoken?.[prev.spoken.length - 1];
                    if (lastBeat) { lastBeat.text += token; lastBeat.pause = prev.pause; }
                    continue;
                }
                if (delivery === 'yell' && lastDelivery !== 'yell') {
                    punches.push({ t, who });
                }
                lastDelivery = delivery;
                if (gesture !== lastGesture || !gestures[who].length) setGesture(who, gesture, t);
                lastGesture = gesture;

                // The plate shows the token as written; the voice says its spoken form, which is several
                // words for a number ("2-0" is "two and oh"), each timed exactly as if it were written out.
                const said = spokenForm(token);
                const beats: Beat[] = [];
                const start = t;
                const pauseScale = delivery === 'sneak' ? 0.45 : delivery === 'yell' ? 0.8 : 1;
                for (const text of said === token ? [token] : said.split(/\s+/).filter(Boolean)) {
                    const before = beats[beats.length - 1];
                    if (before) t += before.dur + before.pause;
                    const n = syllables(text);
                    const weight = Math.min(2.4, Math.max(0.6, 0.45 + 0.55 * (n / 1.45)));
                    const dur = slot * weight;
                    const pause = (PUNCTUATION_MS[trailingMark(text)] ?? 0) * pauseScale;
                    beats.push({ text, t, dur, pause });

                    // mouth flaps, one per syllable
                    const flapsN = Math.max(1, Math.min(n, Math.floor(dur / MIN_SYLLABLE_MS)));
                    const each = dur / flapsN;
                    for (let k = 0; k < flapsN; k++) flaps[who].push([t + k * each, t + k * each + each * MOUTH_OPEN_SHARE]);
                    voice[who].push({ t0: t, t1: t + dur, delivery });
                }
                const last = beats[beats.length - 1];
                const word: Word = {
                    space: words.length ? pendingSpace : '', pieces: [{ text: token, delivery }], t: start,
                    dur: beats.length > 1 ? last.t + last.dur - start : last.dur, pause: last.pause, delivery,
                };
                if (said !== token) word.spoken = beats;
                words.push(word);
                pendingSpace = '';

                t += last.dur + last.pause;
            }
        };

        const lastTextPart = event.parts.findLastIndex(p => p.kind === 'text' && /\S/.test(p.text));
        let trailingCutoffRewound = false;
        let lastCueT = -1;
        for (let pi = 0; pi < event.parts.length; pi++) {
            const part = event.parts[pi];
            if (part.kind === 'text') speak(part.text, part.style);
            else {
                // On a cut-off line, drop the trailing dash pause before trailing cues so they
                // stay at t1 instead of landing after the next line's t0.
                if (pi > lastTextPart && !trailingCutoffRewound) {
                    const textSoFar = words.map(w => w.space + w.pieces.map(p => p.text).join('')).join('');
                    const last = words[words.length - 1] as Word | undefined;
                    if (last?.pause && endsCut(textSoFar)) { t -= last.pause; trailingCutoffRewound = true; }
                }
                const g = applyCue(part.cue, event.line, who);
                lastCueT = Math.max(lastCueT, t);
                if (g) { inlineGesture = g; if (g !== lastGesture) { setGesture(who, g, t); lastGesture = g; } }
            }
        }

        const text = words.map(w => w.space + w.pieces.map(p => p.text).join('')).join('');
        const cutoff = endsCut(text);
        const lastWord = words[words.length - 1] as Word | undefined;
        // the closing punctuation pause becomes the gap before the next line
        if (lastWord?.pause && !trailingCutoffRewound) t -= lastWord.pause;
        const t1 = t;
        const after = event.after ?? gestureAfter(who, lastGesture);
        const afterAt = Math.max(t1, gestures[who][gestures[who].length - 1]?.t ?? 0);
        setGesture(who, after, afterAt);
        rest[who] = after;
        const end = Math.max(cutoff ? t1 : t1 + Math.max(LINE_GAP_MS, lastWord?.pause ?? 0), lastCueT);
        t = end;

        // merge voice runs split only by short pauses so the body keeps moving through a sentence
        const runs = voice[who];
        for (let k = runs.length - 1; k > 0; k--) {
            const a = runs[k - 1], b = runs[k];
            if (a.t1 < t0) break;
            if (b.t0 - a.t1 < 220 && a.delivery === b.delivery) { a.t1 = b.t1; runs.splice(k, 1); }
        }
        lines.push({ index: lines.length, sourceLine: event.line, speaker: who, t0, t1, end, cutoff, words, text, ...(inFlashback ? { flashback: true as const } : {}) });
    }
    crossEdgesBefore(events.length);

    const showEnd = t;
    const art = Object.fromEntries(CHARACTERS.map(c => [c, Array.from(new Set(gestures[c].flatMap(key => posesFor(c, key.value))))])) as Timeline['art'];
    // A new reaction replaces the same host's previous one. Neither particles nor
    // their audio may linger beyond the replacement, a flashback's edge or the end of the scene.
    const transitionStarts = flashbacks.flatMap(span => [span.t0, span.leaving]);
    for (let i = 0; i < reactions.length; i++) {
        const next = reactions.slice(i + 1).find(r => r.who === reactions[i].who);
        const nextTransition = transitionStarts.find(at => at >= reactions[i].t);
        reactions[i].duration = Math.max(0, Math.min(reactions[i].duration, (next?.t ?? showEnd) - reactions[i].t, (nextTransition ?? showEnd) - reactions[i].t, showEnd - reactions[i].t));
    }
    return {
        meta, duration: showEnd + OUTRO_MS, showEnd, segment: meta.segment ?? showEnd - INTRO_MS,
        lines, gestures, flaps, voice, monitor, shots, sounds, reactions: reactions.filter(r => r.duration > 0), punches, clears,
        ...(flashbacks.length ? { flashbacks } : {}), art,
    };
}

// ---------- reading a frame ----------

/** index of the last item with time ≤ t, or -1 */
const lastAt = <T>(items: T[], t: number, time: (item: T) => number) => {
    let lo = 0, hi = items.length - 1, found = -1;
    while (lo <= hi) {
        const mid = (lo + hi) >> 1;
        if (time(items[mid]) <= t) { found = mid; lo = mid + 1; } else hi = mid - 1;
    }
    return found;
};

export interface HostFrame {
    reaction: ReactionFrame | null;
    gesture: string;
    /** Show time since this pose began; physical beats freeze and seek with playback. */
    gestureMs: number;
    open: boolean;
    /** body motion while words are coming out */
    motion: Motion | null;
    delivery: Delivery | null;
    /** recoiling from the other host's yell */
    flinch: boolean;
}

export interface CaptionFrame {
    line: number;
    shown: number;
    active: boolean;
    /** this line was cut off and the next one has started */
    knocked: boolean;
}

/** a flashback on screen */
export interface FlashbackFrame {
    /** its index in the timeline's flashbacks */
    span: number;
    tag: string;
    /** going in or coming out, and how far through (0 to 1); null between the two */
    transition: { edge: 'entry' | 'exit'; progress: number } | null;
}

export interface Frame {
    phase: Phase;
    hosts: Record<CharacterId, HostFrame>;
    captions: Record<CharacterId, CaptionFrame | null>;
    monitor: number;
    shot: Shot;
    /** most recent yell onset within the last second */
    punch: { who: CharacterId; index: number } | null;
    line: number;
    /** ms left in the segment; negative in overtime */
    clock: number;
    /** the flashback playing, from the start of its entry transition to the end of its exit */
    flashback: FlashbackFrame | null;
    /** what both hosts wear on the lapel: the episode's, or a flashback's own while it plays */
    lapel: Lapel | null;
}

const flashbackAt = (tl: Timeline, t: number): FlashbackFrame | null => {
    const spans = tl.flashbacks ?? [];
    const index = lastAt(spans, t, span => span.t0);
    const span = spans[index];
    if (!span || t >= span.t1) return null;
    const transition = t < span.entered ? { edge: 'entry' as const, progress: (t - span.t0) / (span.entered - span.t0) }
        : t >= span.leaving ? { edge: 'exit' as const, progress: (t - span.leaving) / (span.t1 - span.leaving) }
        : null;
    return { span: index, tag: span.tag, transition };
};

export function frameAt(tl: Timeline, t: number): Frame {
    const phase = phaseAt(t, tl.showEnd);
    const line = lastAt(tl.lines, t, l => l.t0);
    const lastClear = tl.clears.length ? tl.clears[lastAt(tl.clears, t, x => x)] ?? -1 : -1;
    const punchIndex = lastAt(tl.punches, t, p => p.t);
    const punch = punchIndex >= 0 && t - tl.punches[punchIndex].t < 900 ? { who: tl.punches[punchIndex].who, index: punchIndex } : null;

    const hosts = {} as Frame['hosts'];
    const captions = {} as Frame['captions'];
    for (const who of CHARACTERS) {
        const g = tl.gestures[who];
        const gestureKey = g[Math.max(0, lastAt(g, t, k => k.t))];
        const gesture = gestureKey?.value ?? 'rest';
        const f = tl.flaps[who];
        const fi = lastAt(f, t, x => x[0]);
        const open = fi >= 0 && t < f[fi][1];
        const v = tl.voice[who];
        const vi = lastAt(v, t, x => x.t0);
        const speaking = vi >= 0 && t < v[vi].t1 ? v[vi] : null;
        const reaction = tl.reactions.find(r => r.who === who && r.t <= t && t < r.t + r.duration);
        hosts[who] = {
            reaction: reaction ? { effect: reaction.effect, elapsed: t - reaction.t, duration: reaction.duration } : null,
            gesture, gestureMs: Math.max(0, t - (gestureKey?.t ?? 0)), open,
            motion: speaking ? DELIVERIES[speaking.delivery].motion : null,
            delivery: speaking?.delivery ?? null,
            flinch: !!punch && punch.who !== who && t - tl.punches[punch.index].t < 520,
        };

        // each host keeps their latest line on screen until they speak again or a clear
        let ci = line;
        while (ci >= 0 && tl.lines[ci].speaker !== who) ci--;
        const l = ci >= 0 ? tl.lines[ci] : null;
        if (!l || l.t0 < lastClear) { captions[who] = null; continue; }
        const shown = lastAt(l.words, t, w => w.t) + 1;
        captions[who] = { line: ci, shown, active: ci === line, knocked: l.cutoff && line > ci };
    }

    const shotKey = tl.shots[lastAt(tl.shots, t, k => k.t)]?.value ?? 'auto';
    let shot: Shot = shotKey;
    if (shotKey === 'auto') {
        shot = 'wide';
        for (const who of CHARACTERS) if (gestureAction(hosts[who].gesture) === 'lean' && line >= 0 && tl.lines[line].speaker === who) shot = `close ${who}` as Shot;
    }

    const flashback = flashbackAt(tl, t);
    const spanLapel = flashback ? tl.flashbacks![flashback.span].lapel : undefined;
    return {
        phase, hosts, captions,
        monitor: Math.max(0, lastAt(tl.monitor, t, k => k.t)),
        shot, punch, line,
        clock: tl.segment - Math.max(0, Math.min(t, tl.showEnd) - INTRO_MS),
        flashback,
        lapel: spanLapel !== undefined ? spanLapel : tl.meta.lapel ?? null,
    };
}

/** What a viewer can see in a frame. The show only re-renders when this changes. */
export const frameSignature = (f: Frame) => {
    let s = `${f.phase}|${f.monitor}|${f.shot}|${f.punch?.index ?? -1}|${f.line}|${Math.ceil(f.clock / 1000)}`;
    for (const who of CHARACTERS) {
        const h = f.hosts[who];
        const c = f.captions[who];
        s += `|${h.gesture}${h.open ? 1 : 0}${h.motion ?? '-'}${h.flinch ? 1 : 0}|${c ? `${c.line}.${c.shown}.${c.active ? 1 : 0}${c.knocked ? 1 : 0}` : '-'}`;
        // Publish the short contact animation, then return to sparse updates.
        if (who === 'don' && gestureAction(h.gesture) === 'pound') s += `|impact:${Math.min(10, Math.floor(h.gestureMs / 16))}`;
        if (h.reaction) s += `|fx:${h.reaction.effect}:${Math.floor(h.reaction.elapsed / 32)}`;
    }
    // transitions publish in steps, like a reaction's particles, then the look holds still
    const fb = f.flashback;
    if (fb) s += `|flashback:${fb.span}${fb.transition ? `:${fb.transition.edge}:${Math.floor(fb.transition.progress * 24)}` : ''}|lapel:${f.lapel ?? '-'}`;
    return s;
};

/** The frame on screen, and whether show time jumped to it (a seek) rather than playing into it. */
export interface ShownFrame {
    frame: Frame;
    signature: string;
    /** The studio shows a jumped-to frame at once: no pose crossfade, and the monitor graphic already up. */
    jumped: boolean;
}

export const shownFrame = (frame: Frame, jumped = false): ShownFrame => ({ frame, signature: frameSignature(frame), jumped });

/**
 * The frame on screen after a transport output. It's the same object when nothing visible changed,
 * so the studio only re-renders on a change. A jump holds until the next visible change, so pressing
 * play on the frame a seek landed on doesn't turn it back into a crossfade.
 */
export function nextShownFrame(shown: ShownFrame, tl: Timeline, out: { time: number; jumped: boolean }, { force = false } = {}): ShownFrame {
    const next = shownFrame(frameAt(tl, out.time), out.jumped);
    const changed = next.signature !== shown.signature;
    if (!changed && !force && !out.jumped) return shown;
    return { ...next, jumped: out.jumped || (!changed && shown.jumped) };
}

export const lineAtTime = (tl: Timeline, t: number) => lastAt(tl.lines, t, l => l.t0);
