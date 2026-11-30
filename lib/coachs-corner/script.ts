import {
    CAST, CHARACTERS, gestureHelp, isLapel, LAPELS, SHOTS, SOUNDS, SPEEDS, resolveDelivery, resolveGesture,
    type CharacterId, type Delivery, type Lapel, type Reaction, type Shot, type Sound,
} from './cast';
import { AWARDS, findAward, type AwardId } from '../awards';
import { EFFECTS } from './effects';
import { FX_REFERENCE } from './script-reference';

// Parser for Coach's Corner screenplays. The format is documented in docs/coachs-corner.md; in short:
//
//   ---                                  front matter: title, week, season, stats, date, segment, pace, lapel
//   DON (point): Yeah. !!THE DRAFT.!!    a line: speaker, optional (gesture, delivery, speed, then X)
//     [beat] {sneak: muttered aside}     indented lines continue it; [cues] and {styles} work inline
//   [don: stare, 1.9s] Don stares.       a stage line: cues and a hold; trailing text is a note
//   >> matchup HH 41.5 NPD 38            the desk monitor cuts to a graphic
//   # a comment

export interface Meta {
    title: string;
    week?: number;
    season?: number;
    /** the season the player cards quote, when it isn't the one before `season`; always earlier than it */
    stats?: number;
    date?: string;
    /** planned segment length in ms; the on-air clock runs into overtime past it */
    segment?: number;
    /** words per minute at normal delivery */
    pace: number;
    /** something both hosts wear on the lapel all episode, whatever Don's suit */
    lapel?: Lapel;
}

/** a player a graphic cites: by name, or by name and Fantrax id (no asterisks) when two players share it */
export interface PlayerRef { name: string; id?: string }
/** a team a graphic names, as written, on the line that names it */
export interface TeamRef { ref: string; line: number }

export type Graphic =
    | { type: 'off' } | { type: 'bars' } | { type: 'static' } | { type: 'logo' }
    | { type: 'title'; title: string; sub?: string }
    | { type: 'team'; team: string; caption?: string }
    | { type: 'matchup'; home: string; away: string; homeScore?: string; awayScore?: string; caption?: string; status?: 'final' }
    | { type: 'pick'; pick: string; team?: string; player: string; detail?: string }
    | { type: 'stat'; value: string; label?: string; detail?: string; team?: string; player?: PlayerRef }
    | { type: 'list'; title: string; rows: { team?: string; label?: string; value: string }[] }
    | { type: 'standings'; title: string; rows: { team: string; wins: number; losses: number; points: string }[] }
    | { type: 'compare'; home: string; away: string; homeScore?: string; awayScore?: string; rows: { label: string; home: string; away: string; highlight?: boolean }[] }
    | { type: 'numbers'; team?: string; player?: PlayerRef; caption?: string; items: { value: string; label: string }[] }
    | { type: 'player'; player: PlayerRef; team?: string; caption?: string; mood?: 'hearts' }
    | { type: 'gap'; base: PlayerRef; others: PlayerRef[] }
    /** one player's number for two teams, the team he left first */
    | { type: 'split'; player: PlayerRef; label?: string; sides: [SplitSide, SplitSide] }
    /** a free-agent move: claimed by, dropped by, a team's swap (player in, player out), or still unclaimed */
    | { type: 'wire'; action: WireAction; team?: string; player: PlayerRef; out?: PlayerRef; detail?: string; stats?: WireStats[] }
    /** a league award's trophy art beside who has won it and when, or who never has */
    | { type: 'trophy'; award: AwardId; rows: TrophyRow[] };

/** one name on a trophy card: when they won it, as written, or null for never */
export interface TrophyRow { name: string; won: string | null }

/** one team's half of a split: the team, the player's number there, and an optional line under it */
export interface SplitSide { team: string; value: string; detail?: string }

/** this season's fantasy line for one wire player, as the writer sourced it (the player snapshot only quotes last season) */
export interface WireStats { fpts?: string; fpg?: string }

export type WireAction = 'claim' | 'drop' | 'swap' | 'free';
const WIRE_ACTIONS: Record<string, WireAction> = { claim: 'claim', claimed: 'claim', add: 'claim', drop: 'drop', dropped: 'drop', swap: 'swap', free: 'free', available: 'free' };

export type Cue =
    | { type: 'pause'; ms: number }
    | { type: 'reaction'; who: CharacterId; effect: Reaction; duration: number }
    | { type: 'pose'; who: CharacterId; gesture: string }
    | { type: 'cam'; shot: Shot }
    | { type: 'sfx'; sound: Sound }
    | { type: 'monitor'; graphic: Graphic }
    | { type: 'clear' };

export interface Span {
    delivery?: Delivery;
    speed?: number;
    /** absolute words per minute, overriding pace and delivery */
    wpm?: number;
    gesture?: string;
}

export type Part = { kind: 'text'; text: string; style: Span } | { kind: 'cue'; cue: Cue };

export type ScriptEvent =
    | { kind: 'line'; line: number; speaker: CharacterId; style: Span; after?: string; parts: Part[] }
    | { kind: 'stage'; line: number; cues: Cue[]; note?: string };

export interface Diagnostic {
    line: number;
    severity: 'error' | 'warning';
    message: string;
}

/** where a flashback's lines were first said: a week of this season or an earlier one, or the pilot */
export type FlashbackSource = { week: number; season?: number } | { pilot: true };

/** A flashback week's key in an episode's flashback snapshots (GLOSSARY.md): "2027 week 4", or "pilot" for the bundled pilot. */
export type FlashbackWeekKey = `${number} week ${number}` | 'pilot';

/** A [flashback: …] … [end flashback] block: earlier lines copied in, played as the past. */
export interface Flashback {
    /** the script line of its [flashback: …] header */
    line: number;
    /** null when the header names no source the parser understands */
    source: FlashbackSource | null;
    /** how far back the source is, as the tag reads it: "2 WEEKS AGO", "LAST SEASON"; empty when it can't be counted */
    tag: string;
    /** the header's don: gesture, Don's pose as the block starts; absent when he keeps what he's holding */
    don?: string;
    /** the header's lapel: for the block, null for lapel: none; absent when it keeps the episode's */
    lapel?: Lapel | null;
    /** the events inside it, from `from` up to but not including `to` */
    from: number;
    to: number;
    /** the key of the week it copies from; null when the header or the front matter can't say which */
    week: FlashbackWeekKey | null;
}

/** One past week a script's flashbacks copy from. Two flashbacks to the same week share one. */
export interface FlashbackWeek {
    key: FlashbackWeekKey;
    /** the published episode Publish copies from: that season and week, or the bundled pilot */
    source: { season: number; week: number } | { pilot: true };
    /** the first header naming it, as written, and its line */
    header: string;
    line: number;
    /** how many monitor cuts its blocks copy */
    cuts: number;
    /** the players and teams those cuts name, which resolve against its flashback snapshot */
    playerRefs: PlayerRef[];
    teamRefs: TeamRef[];
}

export interface Script {
    meta: Meta;
    events: ScriptEvent[];
    /** in script order, never overlapping */
    flashbacks: Flashback[];
    diagnostics: Diagnostic[];
    /** every team this week's graphics name, in script order; the teams module checks them against a team list. A flashback's are its week's. */
    teamRefs: TeamRef[];
    /** the weeks the flashbacks copy from, in script order */
    flashbackWeeks: FlashbackWeek[];
    /** flashbacks to a week whose header names no season, in an episode without season:, so no week can be found for them */
    seasonlessFlashbacks: SeasonlessFlashback[];
}

/** A flashback header naming a week but no season, in an episode with no season: to look in. */
export type SeasonlessFlashback = Pick<FlashbackWeek, 'header' | 'line' | 'cuts'>;

/** whether `script.events[index]` sits inside a flashback, so it's another week's material */
export const replayed = (script: Script, index: number) => script.flashbacks.some(block => block.from <= index && index < block.to);

export const DEFAULT_PACE = 198;
const MIN_WPM = 40;
const MAX_WPM = 500;
const parseWpm = (raw: string): number | null => {
    const n = Number(raw);
    return Number.isInteger(n) && n >= MIN_WPM && n <= MAX_WPM ? n : null;
};
const NAMED_PAUSES: Record<string, number> = { beat: 450, pause: 1000, 'long pause': 2400 };

/** the Script reference's fx: examples, each at its default length */
const FX_HELP = (() => {
    const examples = FX_REFERENCE.map(fx => `${fx.example} ${fx.length}`);
    const last = examples.pop();
    return `Use ${examples.length ? `${examples.join(', ')} or ${last}` : last}; duration must be 100ms–12s.`;
})();

const parseDuration = (raw: string): number | null => {
    const m = raw.trim().match(/^(\d+(?:\.\d+)?)\s*(ms|s|sec|secs|seconds?)?$/i);
    if (!m) return null;
    const n = Number(m[1]);
    return /^ms$/i.test(m[2] ?? '') ? n : n * 1000;
};

// "3:30" or "210s" or "3.5m"
const parseClock = (raw: string): number | null => {
    const mmss = raw.trim().match(/^(\d+):(\d{1,2})$/);
    if (mmss) return (Number(mmss[1]) * 60 + Number(mmss[2])) * 1000;
    const mins = raw.trim().match(/^(\d+(?:\.\d+)?)\s*m(in)?$/i);
    if (mins) return Number(mins[1]) * 60000;
    return parseDuration(raw);
};

// ---------- typography ----------

/** straight quotes, double hyphens and triple dots to their typographic forms */
export const smarten = (text: string) =>
    text
        .replace(/\.\.\./g, '…')
        .replace(/-{2,3}/g, '—')
        .replace(/(^|[\s([{—])"/g, '$1“')
        .replace(/"/g, '”')
        .replace(/(^|[\s([{—])'(?=\w)/g, '$1‘')
        .replace(/'/g, '’');

/** straight apostrophes and trimmed whitespace so player refs match archive and NHL lookups */
export const normalizePlayerName = (name: string) => name.replace(/[\u2018\u2019]/g, "'").trim();

// ---------- tokenising helpers ----------

/** splits on whitespace, keeping "quoted strings" (straight or curly) together; quoted tokens are marked */
const tokenize = (raw: string) => {
    const tokens: { value: string; quoted: boolean }[] = [];
    const re = /"([^"]*)"|“([^”]*)”|(\S+)/g;
    let m: RegExpExecArray | null;
    while ((m = re.exec(raw))) {
        if (m[3] !== undefined) tokens.push({ value: m[3], quoted: false });
        else tokens.push({ value: m[1] ?? m[2], quoted: true });
    }
    return tokens;
};

const isNumberish = (s: string) => /^[+-]?\d+(\.\d+)?$/.test(s);

const ID_ERROR = 'Write the Fantrax id without its asterisks, like "Elias Pettersson" #048x9.';
/** a Fantrax id written after a quoted name: #048x9 */
const fantraxId = (token: string) => /^#([0-9a-z]+)$/i.exec(token)?.[1].toLowerCase();
const playerRef = (name: string, id: string | undefined): PlayerRef => (id ? { name, id } : { name });

/** a cue body's rows: split on commas and pipes, except inside "quotes", so "2019–20, 2020–21" stays one value */
const splitRows = (body: string) => {
    const rows: string[] = [];
    let row = '';
    let close: string | null = null;
    for (const ch of body) {
        if (close) { if (ch === close) close = null; } else if (ch === '"') close = '"'; else if (ch === '“') close = '”';
        else if (ch === ',' || ch === '|') { rows.push(row); row = ''; continue; }
        row += ch;
    }
    rows.push(row);
    return rows.map(r => r.trim()).filter(Boolean);
};

export const GRAPHIC_TYPES = ['off', 'bars', 'static', 'logo', 'title', 'team', 'matchup', 'compare', 'numbers', 'pick', 'stat', 'player', 'gap', 'split', 'list', 'standings', 'wire', 'trophy'] as const;

/** one monitor graphic; graphicTeams says which teams it names */
export const parseGraphic = (raw: string): { graphic?: Graphic; error?: string } => {
    const trimmed = raw.trim();
    const space = trimmed.search(/\s/);
    const type = (space < 0 ? trimmed : trimmed.slice(0, space)).toLowerCase();
    let rest = space < 0 ? '' : trimmed.slice(space + 1).trim();
    // stat and numbers can feature a player's headshot: with "Brady Tkachuk", or with "Elias Pettersson" #048x9
    let player: PlayerRef | undefined;
    const featured = type === 'stat' || type === 'numbers' ? rest.match(/(?:^|\s)with\s+(?:"([^"]+)"|“([^”]+)”)(?:\s+(#\S*))?/i) : null;
    if (featured) {
        if (featured[3] && !fantraxId(featured[3])) return { error: ID_ERROR };
        player = playerRef(normalizePlayerName(featured[1] ?? featured[2]), featured[3] && fantraxId(featured[3]));
        rest = (rest.slice(0, featured.index) + ' ' + rest.slice(featured.index! + featured[0].length)).trim();
    }
    const tokens = tokenize(rest);
    // player, gap and wire name players in quotes, each optionally followed by its Fantrax id
    const named: PlayerRef[] = [];
    const unnamed: string[] = [];
    let badId = false;
    if (type === 'player' || type === 'gap' || type === 'wire') tokens.forEach((t, i) => {
        // player names keep straight apostrophes: the archive and NHL lookups compare them literally (O'Reilly)
        if (t.quoted) named.push({ name: normalizePlayerName(t.value) });
        else if (t.value.startsWith('#') && tokens[i - 1]?.quoted) {
            const id = fantraxId(t.value);
            if (id) named[named.length - 1] = playerRef(named[named.length - 1].name, id); else badId = true;
        } else unnamed.push(t.value);
    });
    if (badId) return { error: ID_ERROR };
    const quoted = tokens.filter(t => t.quoted).map(t => smarten(t.value));
    const bare = tokens.filter(t => !t.quoted).map(t => t.value);

    switch (type) {
        case 'off': case 'bars': case 'static': case 'logo':
            return { graphic: { type } };
        case 'title': {
            const title = quoted[0] ?? smarten(rest);
            if (!title) return { error: 'A title graphic needs some text, like >> title "Opening week".' };
            return { graphic: { type, title, sub: quoted[1] } };
        }
        case 'team': {
            if (!bare[0]) return { error: 'Name the team, like >> team HH "Leading the league".' };
            return { graphic: { type, team: bare[0], caption: quoted[0] } };
        }
        case 'matchup': {
            const final = bare.some(t => /^final$/i.test(t));
            const names = bare.filter(t => !isNumberish(t) && !/^(vs\.?|v|final)$/i.test(t));
            if (names.length !== 2) return { error: 'A matchup needs two teams, like >> matchup HH 41.5 NPD 38.' };
            const scoreAfter = (name: string) => {
                const i = bare.indexOf(name);
                return isNumberish(bare[i + 1] ?? '') ? bare[i + 1] : undefined;
            };
            if (final && names.some(name => scoreAfter(name) === undefined)) {
                return { error: 'A final matchup needs both scores, like >> matchup HH 41.5 NPD 38 final.' };
            }
            return {
                graphic: { type, home: names[0], away: names[1], homeScore: scoreAfter(names[0]), awayScore: scoreAfter(names[1]), caption: quoted[0], ...(final ? { status: 'final' as const } : {}) },
            };
        }
        case 'pick': {
            const pick = bare.find(t => /^#?\d+$/.test(t));
            const who = bare.find(t => t !== pick);
            if (!pick || !quoted[0]) return { error: 'A pick needs a number and a player, like >> pick 3 HH "Ivar Stenberg" (the team is optional).' };
            return { graphic: { type, pick: pick.replace('#', ''), team: who || undefined, player: quoted[0], detail: quoted[1] } };
        }
        case 'stat': {
            const [first, ...others] = tokens;
            if (!first) return { error: 'A stat needs a value, like >> stat "76th" "Tom Wilson" "overall pick".' };
            const labels = others.filter(t => t.quoted).map(t => smarten(t.value));
            const ref = others.find(t => !t.quoted)?.value;
            return { graphic: { type, value: smarten(first.value), label: labels[0], detail: labels[1], team: ref || undefined, ...(player ? { player } : {}) } };
        }
        case 'compare': {
            // first segment names the teams (and scores), each later one is "label home away"
            const [head, ...segments] = rest.split(/[,|]/).map(r => r.trim()).filter(Boolean);
            const headTokens = (head ?? '').split(/\s+/);
            const names = headTokens.filter(t => !isNumberish(t) && !/^(vs\.?|v)$/i.test(t));
            if (names.length !== 2) return { error: 'A compare starts with two teams, like >> compare Reapers 158 TEEHAW 114.1, G 12 8, Hit 29 17.' };
            const scoreAfter = (name: string) => {
                const i = headTokens.indexOf(name);
                return isNumberish(headTokens[i + 1] ?? '') ? headTokens[i + 1] : undefined;
            };
            const rows = [];
            for (const seg of segments) {
                const m = seg.match(/^(\*)?(.+?)\s+(\S+)\s+(\S+)$/);
                if (!m) return { error: `“${seg}” should be a label and two values, like Hit 29 17.` };
                rows.push({ label: smarten(m[2]), home: m[3], away: m[4], highlight: m[1] ? true : undefined });
            }
            if (!rows.length) return { error: 'A compare needs at least one stat row, like G 12 8.' };
            return { graphic: { type, home: names[0], away: names[1], homeScore: scoreAfter(names[0]), awayScore: scoreAfter(names[1]), rows } };
        }
        case 'numbers': {
            // an optional "caption" closes the line
            const captioned = rest.match(/\s*(?:"([^"]*)"|“([^”]*)”)\s*$/);
            const caption = captioned ? smarten(captioned[1] ?? captioned[2]) : undefined;
            if (captioned) rest = rest.slice(0, captioned.index);
            const segments = rest.split(/[,|]/).map(r => r.trim()).filter(Boolean);
            let ref: string | undefined;
            const first = segments[0]?.match(/^([^\s\d"“][^\s]*)\s+(.*)$/);
            if (first && !isNumberish(first[1])) { ref = first[1]; segments[0] = first[2]; }
            const items = segments.map(seg => {
                const m = seg.match(/^(\S+)\s*(.*)$/);
                return { value: m?.[1] ?? seg, label: smarten(m?.[2] ?? '') };
            });
            if (!items.length) return { error: 'Numbers need at least one value, like >> numbers HH 1 goal, 18 assists.' };
            return { graphic: { type, team: ref || undefined, items, ...(player ? { player } : {}), ...(caption ? { caption } : {}) } };
        }
        case 'player': {
            if (!named[0]) return { error: 'Name the player in quotes, like >> player "Tom Wilson" Lali hearts "76th overall".' };
            const mood = unnamed.some(t => t.toLowerCase() === 'hearts') ? 'hearts' as const : undefined;
            const ref = unnamed.find(t => t.toLowerCase() !== 'hearts');
            return { graphic: { type, player: named[0], team: ref || undefined, caption: named[1] ? smarten(named[1].name) : undefined, mood } };
        }
        case 'gap': {
            if (named.length < 2) return { error: 'A gap compares players by last season’s FPts, like >> gap "Tom Wilson" "William Nylander".' };
            return { graphic: { type, base: named[0], others: named.slice(1, 4) } };
        }
        case 'split': {
            // >> split "Alexis Lafreniere" "FP/G" Lali 3.00 "2020–21 to 2024–25", JAGR 5.11 "This season"
            const usage = 'A split shows one player’s number for two teams, like >> split "Alexis Lafreniere" "FP/G" Lali 3.00 "2020–25", JAGR 5.11 "This season".';
            const parts = tokens.map(t => (t.quoted ? t : { ...t, value: t.value.replace(/,+$/, '') })).filter(t => t.quoted || t.value);
            if (!parts[0]?.quoted) return { error: usage };
            let who = playerRef(normalizePlayerName(parts[0].value), undefined);
            let i = 1;
            if (parts[1] && !parts[1].quoted && parts[1].value.startsWith('#')) {
                const id = fantraxId(parts[1].value);
                if (!id) return { error: ID_ERROR };
                who = playerRef(who.name, id);
                i = 2;
            }
            const label = parts[i]?.quoted ? smarten(parts[i++].value) : undefined;
            const sides: SplitSide[] = [];
            while (i < parts.length) {
                const [ref, value] = [parts[i], parts[i + 1]];
                if (!ref || ref.quoted || !value || value.quoted || !isNumberish(value.value)) return { error: usage };
                i += 2;
                const detail = parts[i]?.quoted ? smarten(parts[i++].value) : undefined;
                sides.push({ team: ref.value, value: value.value, ...(detail ? { detail } : {}) });
            }
            if (sides.length !== 2) return { error: usage };
            return { graphic: { type, player: who, ...(label ? { label } : {}), sides: [sides[0], sides[1]] } };
        }
        case 'standings': {
            const titleMatch = rest.match(/^(?:"([^"]*)"|“([^”]*)”)\s*/);
            const title = titleMatch ? smarten(titleMatch[1] ?? titleMatch[2]) : 'Standings';
            const body = titleMatch ? rest.slice(titleMatch[0].length) : rest;
            const entries = body.split(/[,|]/).map(r => r.trim()).filter(Boolean).map(tokenize);
            if (!entries.length || entries.length > 10 || entries.some(row =>
                row.length !== 4 || !row[0].value || !/^\d+$/.test(row[1].value) || !/^\d+$/.test(row[2].value) ||
                !isNumberish(row[3].value) || row.slice(1).some(t => !Number.isFinite(Number(t.value)))
            )) return { error: 'Standings need 1–10 rows of team, wins, losses and fantasy points, like >> standings "Week 1 standings" HH 1 0 212.35, NPD 0 1 174.20.' };
            const rows = entries.map(([ref, wins, losses, points]) => ({
                team: ref.value, wins: Number(wins.value), losses: Number(losses.value), points: points.value,
            }));
            return { graphic: { type, title, rows } };
        }
        case 'list': {
            const titleMatch = rest.match(/^(?:"([^"]*)"|“([^”]*)”)\s*/);
            const title = titleMatch ? smarten(titleMatch[1] ?? titleMatch[2]) : '';
            const body = titleMatch ? rest.slice(titleMatch[0].length) : rest;
            const rows = body.split(/[,|]/).map(r => r.trim()).filter(Boolean).map(row => {
                const [head, ...tail] = tokenize(row);
                const value = tail.map(t => t.value).join(' ');
                return head.quoted ? { label: smarten(head.value), value } : { team: head.value, value };
            });
            if (!rows.length) return { error: 'A list needs rows, like >> list "Standings" HUNG 3-0, JAGR 2-1.' };
            return { graphic: { type, title, rows } };
        }
        case 'trophy': {
            // >> trophy "Jagr Cup" "Quinn Hughes" "2018–19", "Leon Draisaitl" never
            const usage = 'A trophy card names a league award, then 1–4 rows of a quoted name and when they won it, or never, like >> trophy "Jagr Cup" "Quinn Hughes" "2018–19", "Leon Draisaitl" never.';
            // the award quoted by name, or bare by ID: "Jagr Cup", le-magnifique
            const awardMatch = rest.match(/^(?:"([^"]*)"|“([^”]*)”|([^\s"“]+))\s*/);
            if (!awardMatch) return { error: usage };
            const awardName = awardMatch[1] ?? awardMatch[2] ?? awardMatch[3];
            const award = AWARDS.find(a => a.id === findAward(awardName)?.id);
            if (!award) return { error: `“${awardName}” isn’t a league award with trophy art. Use one of: ${AWARDS.map(a => a.name).join(', ')}.` };
            const rows = splitRows(rest.slice(awardMatch[0].length)).map((row): TrophyRow | null => {
                const [head, ...tail] = tokenize(row);
                if (!head?.quoted || !head.value.trim() || !tail.length) return null;
                const won = tail.map(t => t.value).join(' ');
                return { name: smarten(head.value), won: /^never$/i.test(won) ? null : smarten(won) };
            });
            if (!rows.length || rows.length > 4 || rows.some(row => !row)) return { error: usage };
            return { graphic: { type, award: award.id, rows: rows as TrophyRow[] } };
        }
        case 'wire': {
            // >> wire claim JAGR "Ryan O'Reilly" "Mon. Nov. 9" · >> wire swap HH "In" "Out" "Sun." · >> wire free "Kent Johnson" "…"
            const usage = 'A wire card needs a move, a team and a player, like >> wire claim JAGR "Ryan O’Reilly" "Mon. Nov. 9" (or drop, swap "In" "Out", or free "Player" with no team).';
            // this season's line: fpts 83.75 fpg 5.58, the nth of each belonging to the nth player named
            const stats: WireStats[] = [];
            const statWords = new Set<number>();
            const seen = { fpts: 0, fpg: 0 };
            unnamed.forEach((t, i) => {
                const key = /^fpts$/i.test(t) ? 'fpts' : /^(fpg|fp\/g)$/i.test(t) ? 'fpg' : null;
                if (!key || statWords.has(i)) return;
                const value = unnamed[i + 1];
                if (value === undefined || !isNumberish(value)) return;
                (stats[seen[key]++] ??= {})[key] = value;
                statWords.add(i).add(i + 1);
            });
            const words = unnamed.filter((_, i) => !statWords.has(i));
            const actionToken = words.find(t => WIRE_ACTIONS[t.toLowerCase()]);
            const action = actionToken ? WIRE_ACTIONS[actionToken.toLowerCase()] : undefined;
            const ref = words.find(t => t !== actionToken);
            if (!action || !named[0]) return { error: usage };
            if (action !== 'free' && !ref) return { error: `A ${action} card names the team, like >> wire ${action} JAGR "Ryan O’Reilly".` };
            if (action === 'swap' && !named[1]) return { error: 'A swap names the player in, then the player out, like >> wire swap HH "Mackenzie Blackwood" "John Gibson".' };
            const out = action === 'swap' ? named[1] : undefined;
            const raw = named[action === 'swap' ? 2 : 1]?.name;
            const detail = raw ? smarten(raw) : undefined;
            if (stats.length > (out ? 2 : 1)) return { error: 'Give each player on a wire card one fpts and one fpg, like fpts 83.75 fpg 5.58 (a swap takes the player in first).' };
            return {
                graphic: { type, action, team: ref || undefined, player: named[0], ...(out ? { out } : {}), ...(detail ? { detail } : {}), ...(stats.length ? { stats: [...stats].map(s => s ?? {}) } : {}) },
            };
        }
        default:
            return { error: `“${type}” isn’t a monitor graphic. Use one of: ${GRAPHIC_TYPES.join(', ')}.` };
    }
};

// ---------- cues ----------

interface CueContext {
    speaker?: CharacterId;
    line: number;
    report: (severity: Diagnostic['severity'], message: string) => void;
    teamRefs: (refs: string[]) => void;
}

/** the contents of one [bracket]; returns its cues */
const parseCues = (raw: string, ctx: CueContext): Cue[] => {
    const body = raw.trim();
    const monitor = body.match(/^(?:>>|monitor\s*:)\s*(.*)$/i);
    if (monitor) {
        const { graphic, error } = parseGraphic(monitor[1]);
        if (error) ctx.report('error', error);
        if (graphic) ctx.teamRefs(graphicTeams(graphic));
        return graphic ? [{ type: 'monitor', graphic }] : [];
    }
    const cues: Cue[] = [];
    for (const itemRaw of body.split(',')) {
        const item = itemRaw.trim();
        if (!item) continue;
        const lower = item.toLowerCase();
        const ms = parseDuration(item);
        if (ms !== null) { cues.push({ type: 'pause', ms }); continue; }
        if (lower in NAMED_PAUSES) { cues.push({ type: 'pause', ms: NAMED_PAUSES[lower] }); continue; }
        if (lower === 'clear') { cues.push({ type: 'clear' }); continue; }

        const kv = item.match(/^([a-z]+)\s*:\s*(.+)$/i);
        if (kv) {
            const key = kv[1].toLowerCase();
            const value = kv[2].trim();
            if (key === 'fx') {
                const [who, effect, ...durationParts] = value.toLowerCase().split(/\s+/);
                const known = Object.hasOwn(EFFECTS, effect);
                const duration = durationParts.length ? parseDuration(durationParts.join(' ')) : known ? EFFECTS[effect as Reaction].defaultMs : null;
                if (!(CHARACTERS as readonly string[]).includes(who) || !known ||
                    duration === null || duration < 100 || duration > 12000) {
                    ctx.report('error', FX_HELP);
                } else cues.push({ type: 'reaction', who: who as CharacterId, effect: effect as Reaction, duration });
                continue;
            }
            if (key === 'cam' || key === 'camera') {
                const shot = value.toLowerCase().replace(/\s+/g, ' ').replace(/^close-?up /, 'close ') as Shot;
                if ((SHOTS as readonly string[]).includes(shot)) cues.push({ type: 'cam', shot });
                else ctx.report('error', `“${value}” isn’t a camera shot. Use one of: ${SHOTS.join(', ')}.`);
                continue;
            }
            if (key === 'sfx' || key === 'sound') {
                const sound = value.toLowerCase() as Sound;
                if ((SOUNDS as readonly string[]).includes(sound)) cues.push({ type: 'sfx', sound });
                else ctx.report('error', `“${value}” isn’t a sound. Use one of: ${SOUNDS.join(', ')}.`);
                continue;
            }
            const who = CHARACTERS.find(c => c === key || CAST[c].name.toLowerCase() === key);
            if (who) {
                const gesture = resolveGesture(who, value);
                if (gesture) cues.push({ type: 'pose', who, gesture });
                else ctx.report('error', `${CAST[who].name} has no “${value}” gesture. Try: ${gestureHelp(who)}`);
                continue;
            }
            ctx.report('error', `“${kv[1]}:” isn’t a cue. Use cam:, sfx:, don:, ron: or >> for the monitor.`);
            continue;
        }

        if (ctx.speaker) {
            const gesture = resolveGesture(ctx.speaker, item);
            if (gesture) { cues.push({ type: 'pose', who: ctx.speaker, gesture }); continue; }
        }
        const owners = CHARACTERS.filter(c => resolveGesture(c, item));
        if (!ctx.speaker && owners.length) {
            ctx.report('error', `Say whose gesture “${item}” is, like [${owners[0]}: ${item}].`);
        } else {
            ctx.report('error', `“${item}” isn’t a cue. Use a gesture, a pause like 1.5s or beat, clear, cam:, sfx: or >>.`);
        }
    }
    return cues;
};

/** a run of (modifier, modifier) words used by line headers and {style: …} spans */
const parseStyleWords = (raw: string, who: CharacterId, report: CueContext['report']) => {
    const style: Span = {};
    let after: string | undefined;
    const words = raw.split(/[\s,]+/).filter(Boolean);
    for (let i = 0; i < words.length; i++) {
        const w = words[i].toLowerCase();
        if (w === 'then' || w === 'to') {
            const next = words[++i];
            const gesture = next ? resolveGesture(who, next) : null;
            if (gesture) after = gesture;
            else report('error', `“${w}” needs a gesture after it, like (then stare).`);
            continue;
        }
        const delivery = resolveDelivery(w);
        if (delivery) { style.delivery = delivery; continue; }
        if (w in SPEEDS) { style.speed = SPEEDS[w]; continue; }
        const wpm = w.match(/^(\d+)(wpm)?$/);
        if (wpm) {
            const n = parseWpm(wpm[1]);
            if (n !== null) style.wpm = n;
            else report('error', `Speaking speed must be ${MIN_WPM}–${MAX_WPM} wpm, like 180wpm.`);
            continue;
        }
        const gesture = resolveGesture(who, w);
        if (gesture) { style.gesture = gesture; continue; }
        report('error', `“${words[i]}” isn’t a gesture, delivery or speed for ${CAST[who].name}.`);
    }
    return { style, after };
};

// ---------- dialogue text ----------

interface Frame { style: Span; close: '!!' | '**' | '}' }

/** inline markup to parts: !!yell!!, **firm**, {sneak fast: text}, [cues] */
const parseDialogue = (text: string, who: CharacterId, ctx: CueContext): Part[] => {
    const parts: Part[] = [];
    const stack: Frame[] = [];
    let buf = '';
    const current = (): Span => Object.assign({}, ...stack.map(f => f.style));
    const flush = () => {
        if (buf) parts.push({ kind: 'text', text: buf, style: current() });
        buf = '';
    };
    const toggle = (marker: '!!' | '**', style: Span) => {
        flush();
        const top = stack[stack.length - 1];
        if (top?.close === marker) stack.pop();
        else if (stack.some(f => f.close === marker)) ctx.report('error', `A ${marker} span is closed out of order.`);
        else stack.push({ style, close: marker });
    };

    for (let i = 0; i < text.length; i++) {
        const two = text.slice(i, i + 2);
        // inside a yell, "!!FIVE!!!" closes on the last two marks and keeps the first as text
        if (text.slice(i, i + 3) === '!!!' && stack[stack.length - 1]?.close === '!!') { buf += '!'; continue; }
        if (two === '!!') { toggle('!!', { delivery: 'yell' }); i++; continue; }
        if (two === '**') { toggle('**', { delivery: 'firm' }); i++; continue; }
        const ch = text[i];
        if (ch === '{') {
            const colon = text.indexOf(':', i);
            const close = text.indexOf('}', i);
            if (colon < 0 || (close >= 0 && close < colon)) {
                ctx.report('error', 'A { style span needs a colon, like {sneak: text}.');
                buf += ch;
                continue;
            }
            flush();
            const { style } = parseStyleWords(text.slice(i + 1, colon), who, ctx.report);
            stack.push({ style, close: '}' });
            i = colon;
            if (text[i + 1] === ' ') i++;
            continue;
        }
        if (ch === '}') {
            flush();
            const top = stack[stack.length - 1];
            if (top?.close === '}') stack.pop();
            else ctx.report('error', top ? `Close the ${top.close} span before the }.` : 'There’s a } without a matching {.');
            continue;
        }
        if (ch === '[') {
            const close = text.indexOf(']', i);
            if (close < 0) { ctx.report('error', 'A [ cue is never closed with ].'); buf += ch; continue; }
            flush();
            for (const cue of parseCues(text.slice(i + 1, close), ctx)) parts.push({ kind: 'cue', cue });
            i = close;
            continue;
        }
        buf += ch;
    }
    flush();
    for (const frame of stack) ctx.report('error', `A ${frame.close === '}' ? '{' : frame.close} span is never closed.`);

    // typography after markup so the markers can't be mistaken for quotes; each part sees the
    // character before it, so !!RON!!'s still gets an apostrophe
    let prev = ' ';
    for (const part of parts) {
        if (part.kind !== 'text') continue;
        part.text = smarten(prev + part.text).slice(prev.length);
        prev = part.text.slice(-1) || prev;
    }
    return parts;
};

// ---------- flashbacks ----------

/** The pilot aired as week 0 of the 2027 season, whatever its own front matter says. */
const PILOT_AIRED = { season: 2027, week: 0 };
const MAX_FLASHBACK_LINES = 8;
const FLASHBACK_OPEN_RE = /^\[\s*flashback\s*:([^\]]*)\]/i;
const FLASHBACK_CLOSE_RE = /^\[\s*end\s+flashback\s*\]/i;

const parseFlashbackSource = (raw: string): FlashbackSource | null => {
    const text = raw.trim().toLowerCase().replace(/\s+/g, ' ');
    if (text === 'pilot') return { pilot: true };
    const m = text.match(/^(?:(\d{4}) )?week (\d+)$/);
    if (!m) return null;
    return m[1] ? { season: Number(m[1]), week: Number(m[2]) } : { week: Number(m[2]) };
};

/** the week a source names, a header without a season being in this episode's; null when neither names the season */
const flashbackWeek = (source: FlashbackSource, meta: Meta): Pick<FlashbackWeek, 'key' | 'source'> | null => {
    if ('pilot' in source) return { key: 'pilot', source };
    const season = source.season ?? meta.season;
    return season === undefined ? null : { key: `${season} week ${source.week}`, source: { season, week: source.week } };
};

/** how far back a source is from this episode, as the tag reads it, or why it can't be counted */
const flashbackTag = (meta: Meta, source: FlashbackSource): { tag: string } | { error: string } => {
    if (meta.week === undefined) return { error: 'A flashback counts back from this week. Add week: to the front matter.' };
    const pilot = 'pilot' in source;
    const aired: { season?: number; week: number } = pilot ? PILOT_AIRED : source;
    // an unnamed season is this one; so is the pilot's when the episode doesn't say which season it's in
    const current = meta.season ?? (pilot ? PILOT_AIRED.season : undefined);
    if (aired.season !== undefined && current === undefined) return { error: 'A flashback to an earlier season counts back from this one. Add season: to the front matter.' };
    const seasons = aired.season === undefined || current === undefined ? 0 : current - aired.season;
    if (seasons < 0) return { error: `The ${aired.season} season is later than this one. A flashback goes back to an earlier week.` };
    if (seasons > 0) return { tag: seasons === 1 ? 'LAST SEASON' : `${seasons} SEASONS AGO` };
    const weeks = meta.week - aired.week;
    if (weeks <= 0) return { error: `${pilot ? 'The pilot' : `Week ${aired.week}`} is ${weeks === 0 ? 'this week' : 'later than this week'}. A flashback goes back to an earlier week.` };
    return { tag: weeks === 1 ? '1 WEEK AGO' : `${weeks} WEEKS AGO` };
};

// ---------- the document ----------

const SPEAKER_RE = /^([A-Za-z][A-Za-z .'-]{0,24}?)\s*(?:\(([^)]*)\))?\s*:\s?(.*)$/;

const speakerFor = (name: string): CharacterId | null => {
    const key = name.trim().toLowerCase();
    return CHARACTERS.find(c => c === key || CAST[c].name.toLowerCase() === key) ?? null;
};

export function parseScript(source: string): Script {
    const diagnostics: Diagnostic[] = [];
    const events: ScriptEvent[] = [];
    const meta: Meta = { title: '', pace: DEFAULT_PACE };
    let stats: { season: number; line: number } | undefined;
    const lines = source.replace(/\r\n?/g, '\n').split('\n');
    let i = 0;

    const reporter = (line: number) => (severity: Diagnostic['severity'], message: string) =>
        diagnostics.push({ line, severity, message });
    const named: TeamRef[] = [];
    // a flashback's teams are its week's, checked against its flashback snapshot instead
    const weeks = new Map<FlashbackWeekKey, FlashbackWeek>();
    const seasonless: { block: Flashback; header: string }[] = [];
    const teamRefs = (line: number) => (refs: string[]) => {
        const week = flashback?.week ? weeks.get(flashback.week) : undefined;
        for (const ref of refs) if (!flashback) named.push({ ref, line }); else week?.teamRefs.push({ ref, line });
    };

    // front matter
    if (lines[0]?.trim() === '---') {
        const end = lines.findIndex((l, n) => n > 0 && l.trim() === '---');
        if (end < 0) {
            diagnostics.push({ line: 1, severity: 'error', message: 'The front matter starts with --- but never ends with another ---.' });
        } else {
            for (let n = 1; n < end; n++) {
                const raw = lines[n].replace(/\s+#.*$/, '').trim();
                if (!raw || raw.startsWith('#')) continue;
                const m = raw.match(/^([a-z]+)\s*:\s*(.*)$/i);
                const report = reporter(n + 1);
                if (!m) { report('error', 'Front matter lines look like key: value.'); continue; }
                const key = m[1].toLowerCase();
                const value = m[2].trim().replace(/^["']|["']$/g, '');
                if (key === 'title') meta.title = smarten(value);
                else if (key === 'week') { if (/^\d+$/.test(value)) meta.week = Number(value); else report('error', 'week should be a number.'); }
                else if (key === 'season') { if (/^\d{4}$/.test(value)) meta.season = Number(value); else report('error', 'season is the year the season ends in, like 2027.'); }
                else if (key === 'stats') { if (/^\d{4}$/.test(value)) stats = { season: Number(value), line: n + 1 }; else report('error', 'stats is the year an earlier season ends in, like 2025.'); }
                else if (key === 'date') { if (/^\d{4}-\d{2}-\d{2}$/.test(value)) meta.date = value; else report('error', 'date looks like 2026-10-14.'); }
                else if (key === 'segment') { const ms = parseClock(value); if (ms) meta.segment = ms; else report('error', 'segment is a length like 3:30.'); }
                else if (key === 'pace') {
                    const n = /^\d{2,3}$/.test(value) ? parseWpm(value) : null;
                    if (n !== null) meta.pace = n;
                    else report('error', `pace is words per minute (${MIN_WPM}–${MAX_WPM}), like 180.`);
                }
                else if (key === 'lapel') { if (isLapel(value)) meta.lapel = value; else report('error', `lapel is one of: ${LAPELS.join(', ')}.`); }
                else report('warning', `“${m[1]}” isn’t a front matter key; it’s ignored.`);
            }
            i = end + 1;
        }
    }
    // the cards quote a completed season, so stats: must come before the episode's own
    if (stats && meta.season !== undefined && stats.season < meta.season) meta.stats = stats.season;
    else if (stats) diagnostics.push({ line: stats.line, severity: 'error', message: meta.season === undefined
        ? 'stats needs a season: to come before.' : `stats must be a season before ${meta.season}, like ${meta.season - 2}.` });

    let open: Extract<ScriptEvent, { kind: 'line' }> | null = null;
    let openText = '';
    let openLine = 0;
    const closeLine = () => {
        if (!open) return;
        const ctx: CueContext = { speaker: open.speaker, line: openLine, report: reporter(openLine), teamRefs: teamRefs(openLine) };
        open.parts = parseDialogue(openText.trim(), open.speaker, ctx);
        if (!open.parts.some(p => p.kind === 'text' && p.text.trim())) ctx.report('error', `${CAST[open.speaker].name}’s line has no words.`);
        events.push(open);
        open = null;
        openText = '';
    };

    const flashbacks: Flashback[] = [];
    let flashback: Flashback | null = null;
    const openFlashback = (header: string, written: string, line: number) => {
        const report = reporter(line);
        if (flashback) { report('error', `A flashback can’t start inside another. Close the one on line ${flashback.line} with [end flashback] first.`); return; }
        const [sourceText, ...options] = header.split(',');
        const source = parseFlashbackSource(sourceText);
        let tag = '';
        if (!source) report('error', 'Name where the lines come from, like [flashback: week 4], [flashback: pilot] or [flashback: 2027 week 4].');
        else {
            const counted = flashbackTag(meta, source);
            if ('error' in counted) report('error', counted.error); else tag = counted.tag;
        }
        const week = source && flashbackWeek(source, meta);
        if (week && !weeks.has(week.key)) weeks.set(week.key, { ...week, header: written, line, cuts: 0, playerRefs: [], teamRefs: [] });
        const block: Flashback = { line, source, tag, from: events.length, to: events.length, week: week?.key ?? null };
        if (source && !week) seasonless.push({ block, header: written });
        flashback = block;
        for (const option of options) {
            const kv = option.trim().match(/^([a-z]+)\s*:\s*(.+)$/i);
            const key = kv?.[1].toLowerCase();
            const value = kv?.[2].trim() ?? '';
            if (key === 'don') {
                const gesture = resolveGesture('don', value);
                if (gesture) block.don = gesture;
                else report('error', `Don has no “${value}” gesture. Try: ${gestureHelp('don')}`);
            } else if (key === 'lapel') {
                const lapel = value.toLowerCase();
                if (lapel === 'none') block.lapel = null;
                else if (isLapel(lapel)) block.lapel = lapel;
                else report('error', `A flashback’s lapel is one of: ${LAPELS.join(', ')}, or none.`);
            } else report('error', `A flashback header takes only don: and lapel:, like [flashback: week 4, don: remembrance-rest, lapel: poppy]. Put “${option.trim()}” on a stage line inside the block.`);
        }
    };
    const closeFlashback = (block: Flashback) => {
        block.to = events.length;
        const spoken = events.slice(block.from, block.to).filter(e => e.kind === 'line').length;
        if (!spoken) reporter(block.line)('error', 'This flashback has no lines. Copy in the dialogue it replays.');
        else if (spoken > MAX_FLASHBACK_LINES) reporter(block.line)('error', `This flashback has ${spoken} lines. Keep it to ${MAX_FLASHBACK_LINES}.`);
        flashbacks.push(block);
        flashback = null;
    };

    for (; i < lines.length; i++) {
        const lineNo = i + 1;
        const raw = lines[i];
        const trimmed = raw.trim();
        const report = reporter(lineNo);

        if (!trimmed) { closeLine(); continue; }
        if (trimmed.startsWith('#')) continue;

        // indented lines continue the open line
        if (open && /^\s/.test(raw)) { openText += ' ' + trimmed; continue; }

        if (trimmed.startsWith('>>')) {
            closeLine();
            const { graphic, error } = parseGraphic(trimmed.slice(2));
            if (error) report('error', error);
            if (graphic) teamRefs(lineNo)(graphicTeams(graphic));
            if (graphic) events.push({ kind: 'stage', line: lineNo, cues: [{ type: 'monitor', graphic }] });
            continue;
        }

        const opening = trimmed.match(FLASHBACK_OPEN_RE);
        if (opening || FLASHBACK_CLOSE_RE.test(trimmed)) {
            closeLine();
            if (opening) openFlashback(opening[1], opening[0], lineNo);
            else if (flashback) closeFlashback(flashback);
            else report('error', 'There’s an [end flashback] with no [flashback: …] open.');
            continue;
        }

        if (trimmed.startsWith('[')) {
            closeLine();
            const cues: Cue[] = [];
            let rest = trimmed;
            const ctx: CueContext = { line: lineNo, report, teamRefs: teamRefs(lineNo) };
            while (rest.startsWith('[')) {
                const close = rest.indexOf(']');
                if (close < 0) { report('error', 'A [ cue is never closed with ].'); rest = ''; break; }
                cues.push(...parseCues(rest.slice(1, close), ctx));
                rest = rest.slice(close + 1).trim();
            }
            events.push({ kind: 'stage', line: lineNo, cues, note: rest || undefined });
            continue;
        }

        const m = raw.match(SPEAKER_RE);
        const speaker = m ? speakerFor(m[1]) : null;
        if (m && speaker) {
            closeLine();
            const { style, after } = parseStyleWords(m[2] ?? '', speaker, report);
            open = { kind: 'line', line: lineNo, speaker, style, after, parts: [] };
            openText = m[3];
            openLine = lineNo;
            continue;
        }
        // an all-caps NAME: at the margin is a speaker, even mid-speech
        if (m && /^[A-Z]{2,}$/.test(m[1].trim())) {
            closeLine();
            report('error', `“${m[1]}” isn’t in the cast. The speakers are ${CHARACTERS.map(c => CAST[c].name.toUpperCase()).join(' and ')}.`);
            continue;
        }
        if (open) { openText += ' ' + trimmed; continue; }
        report('error', 'This line isn’t dialogue, a [cue] or a >> monitor graphic. Start dialogue with DON: or RON:, and indent lines that continue it.');
    }
    closeLine();
    // openFlashback sets it, which the type checker can't see from here
    const unclosed = flashback as Flashback | null;
    if (unclosed) {
        reporter(unclosed.line)('error', 'This flashback is never closed. End it with [end flashback].');
        closeFlashback(unclosed);
    }

    if (!meta.title) diagnostics.push({ line: 1, severity: 'error', message: 'Give the episode a title in the front matter: title: Draft and opening matchups.' });
    if (!events.some(e => e.kind === 'line')) diagnostics.push({ line: 1, severity: 'error', message: 'The script has no dialogue yet.' });

    // each week's copied cuts and the players they cite
    for (const week of weeks.values()) {
        const cuts = flashbacks.filter(block => block.week === week.key).flatMap(block => monitorGraphics(events.slice(block.from, block.to)));
        week.cuts = cuts.length;
        week.playerRefs = citedPlayers(cuts);
    }

    diagnostics.sort((a, b) => a.line - b.line);
    const seasonlessFlashbacks = seasonless.map(({ block, header }) => ({ header, line: block.line, cuts: monitorGraphics(events.slice(block.from, block.to)).length }));
    return { meta, events, flashbacks, diagnostics, teamRefs: named, flashbackWeeks: [...weeks.values()], seasonlessFlashbacks };
}

/** the graphics events cut to, in order */
const monitorGraphics = (events: ScriptEvent[]): Graphic[] => events.flatMap(e =>
    (e.kind === 'stage' ? e.cues : e.parts.flatMap(p => (p.kind === 'cue' ? [p.cue] : []))).flatMap(c => (c.type === 'monitor' ? [c.graphic] : [])));

/** the players graphics cite, first citation first */
const citedPlayers = (graphics: Graphic[]): PlayerRef[] => {
    const refs = new Map<string, PlayerRef>();
    for (const graphic of graphics) for (const ref of graphicPlayers(graphic)) if (!refs.has(refKey(ref))) refs.set(refKey(ref), ref);
    return [...refs.values()];
};

export const hasErrors = (script: Script) => script.diagnostics.some(d => d.severity === 'error');

/** the season an episode's player cards quote: the one before the episode's, unless `stats:` names an earlier one */
export const statsSeason = (meta: Meta): number | null => meta.stats ?? (meta.season === undefined ? null : meta.season - 1);

/** the players one graphic cites (player, gap, split, wire, or stat/numbers with "…") */
export const graphicPlayers = (graphic: Graphic): PlayerRef[] => {
    if (graphic.type === 'player') return [graphic.player];
    if (graphic.type === 'gap') return [graphic.base, ...graphic.others];
    if (graphic.type === 'split') return [graphic.player];
    if (graphic.type === 'wire') return graphic.out ? [graphic.player, graphic.out] : [graphic.player];
    if ((graphic.type === 'stat' || graphic.type === 'numbers') && graphic.player) return [graphic.player];
    return [];
};

/** the teams one graphic names, as written */
export const graphicTeams = (graphic: Graphic): string[] => {
    switch (graphic.type) {
        case 'team': return [graphic.team];
        case 'matchup': case 'compare': return [graphic.home, graphic.away];
        case 'pick': case 'stat': case 'numbers': case 'player': case 'wire': return graphic.team ? [graphic.team] : [];
        case 'split': return graphic.sides.map(side => side.team);
        case 'standings': return graphic.rows.map(row => row.team);
        case 'list': return graphic.rows.flatMap(row => (row.team ? [row.team] : []));
        default: return [];
    }
};

/** the same player cited twice: names compare loosely, ids exactly */
export const refKey = (ref: PlayerRef) => `${normalizePlayerName(ref.name).toLowerCase()}#${ref.id ?? ''}`;

/** players named by this week's graphics, first citation first, for looking up headshots and stats; a flashback's cite its week's players (FlashbackWeek) */
export const playerRefs = (script: Script): PlayerRef[] =>
    citedPlayers(monitorGraphics(script.events.filter((_, index) => !replayed(script, index))));
