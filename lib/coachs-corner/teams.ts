import { graphicPlayers, graphicTeams, type Diagnostic, type FlashbackWeekKey, type Graphic, type PlayerRef, type TeamRef } from './script';

// Scripts refer to teams loosely: an abbreviation (HH), an owner's first name (Jeremy), the full team name
// or a word from it (Hooterville). Every surface resolves them here, against a studio team list (GLOSSARY.md):
// the draft check against the fact packet's, the editor and Publish against the live one, and an episode
// page against its team snapshot.

export interface StudioTeam {
    id: number;
    name: string;
    abbreviation: string;
    owner: string | null;
    ownerFirst: string | null;
    logo: string | null;
    primary: string;
    secondary: string;
}

export type TeamResolution =
    | { kind: 'team'; team: StudioTeam }
    | { kind: 'unknown' }
    | { kind: 'ambiguous'; candidates: StudioTeam[] };

const norm = (s: string) => s.toLowerCase().normalize('NFD').replace(/[^a-z0-9]/g, '');

// in order: the first tier with any match decides. Only the current abbreviation counts.
const TIERS: ((team: StudioTeam, key: string) => boolean)[] = [
    (t, key) => norm(t.abbreviation) === key,
    (t, key) => !!t.ownerFirst && norm(t.ownerFirst) === key,
    (t, key) => norm(t.name) === key,
    (t, key) => key.length > 2 && t.name.split(/\s+/).some(word => norm(word) === key),
];

const matchTeam = (teams: StudioTeam[], ref: string): TeamResolution => {
    const key = norm(ref);
    if (!key) return { kind: 'unknown' };
    for (const tier of TIERS) {
        const found = [...new Map(teams.filter(t => tier(t, key)).map(t => [t.id, t])).values()];
        if (found.length === 1) return { kind: 'team', team: found[0] };
        if (found.length > 1) return { kind: 'ambiguous', candidates: found };
    }
    return { kind: 'unknown' };
};

export const resolveTeams = (teams: StudioTeam[], refs: TeamRef[]): (TeamRef & TeamResolution)[] =>
    refs.map(ref => ({ ...ref, ...matchTeam(teams, ref.ref) }));

/** the monitor's lookup: the team a cue was checked against, or none when it's unknown or ambiguous */
export const findTeam = (teams: StudioTeam[], ref: string | undefined): StudioTeam | null => {
    if (!ref) return null;
    const match = matchTeam(teams, ref);
    return match.kind === 'team' ? match.team : null;
};

/** The wording the draft check, the editor and Publish share. A cue that isn't exactly one team is an error. */
export const teamDiagnostics = (teams: StudioTeam[], refs: TeamRef[]): Diagnostic[] =>
    resolveTeams(teams, refs).flatMap((result): Diagnostic[] => {
        if (result.kind === 'team') return [];
        const message = result.kind === 'unknown'
            ? `No team matches “${result.ref}”. Use an abbreviation (${teams.map(t => t.abbreviation).join(', ')}), an owner’s first name or a team name.`
            : `“${result.ref}” matches ${result.candidates.length} teams: ${result.candidates
                .map(t => `${t.abbreviation} (${t.name}, ${t.owner ?? 'no owner'})`).join(', ')}. Use the abbreviation of the one you mean.`;
        return [{ line: result.line, severity: 'error', message }];
    });

// A row of an episode's player snapshot (GLOSSARY.md): a cited player's stats-season fantasy line and headshot.
export interface StudioPlayer {
    /** Fantrax id without asterisks; episodes published before ids were stored have none */
    id?: string | null;
    name: string;
    headshot: string | null;
    nhlTeam: string | null;
    positions: string[];
    season: number | null;
    fpts: number | null;
    fpg: number | null;
    games: number | null;
}

/** a championship banner in the rafters */
export interface StudioBanner {
    label: string;
    team: string;
    abbreviation: string;
    primary: string;
    secondary: string;
}

/** by Fantrax id when the cue has one, then by name among rows stored before ids; a bare name by name */
export const findPlayer = (players: StudioPlayer[], ref: PlayerRef) => {
    const named = (p: StudioPlayer) => norm(p.name) === norm(ref.name);
    return (ref.id ? players.find(p => p.id === ref.id) ?? players.find(p => !p.id && named(p)) : players.find(named)) ?? null;
};

/** The teams and players one monitor cut draws from. */
export interface Snapshots { teams: StudioTeam[]; players: StudioPlayer[] }

/** One week's flashback snapshot (GLOSSARY.md): each half is null when that week's episode had none. */
export interface FlashbackSnapshot { teams: StudioTeam[] | null; players: StudioPlayer[] | null }
/** An episode's flashback snapshots, by week key. */
export type FlashbackSnapshots = Partial<Record<FlashbackWeekKey, FlashbackSnapshot>>;

/**
 * What a flashback cut draws (docs/adr/0012): its week's flashback snapshot, or why the monitor shows static instead. It
 * shows static when its week wasn't copied, when it names a team and the week has no team snapshot, or when the week's
 * player snapshot lacks players it cites (`missing`).
 */
export type FlashbackCut = { shows: Snapshots } | { static: 'uncopied' } | { static: 'teamless' } | { static: 'lacking'; missing: PlayerRef[] };

export const flashbackCut = (cut: { value: Graphic; flashbackWeek: FlashbackWeekKey | null }, flashbacks: FlashbackSnapshots | null | undefined): FlashbackCut => {
    const week = cut.flashbackWeek === null ? undefined : flashbacks?.[cut.flashbackWeek];
    if (!week) return { static: 'uncopied' };
    if (!week.teams && graphicTeams(cut.value).length) return { static: 'teamless' };
    const players = week.players ?? [];
    const missing = graphicPlayers(cut.value).filter(ref => !findPlayer(players, ref));
    return missing.length ? { static: 'lacking', missing } : { shows: { teams: week.teams ?? [], players } };
};

/** What a monitor cut resolves against: a cut outside a flashback gets the episode's own snapshots, and a flashback cut what flashbackCut draws, or nothing when it shows static. */
export const snapshotsFor = (cut: { value: Graphic; flashbackWeek?: FlashbackWeekKey | null }, episode: Snapshots, flashbacks: FlashbackSnapshots | null | undefined): Snapshots | null => {
    if (cut.flashbackWeek === undefined) return episode;
    const drawn = flashbackCut({ value: cut.value, flashbackWeek: cut.flashbackWeek }, flashbacks);
    return 'shows' in drawn ? drawn.shows : null;
};
