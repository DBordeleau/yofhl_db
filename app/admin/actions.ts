'use server';

import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import {
    AdminSessionError, attemptAdminLogin, endSession, requireAdmin,
} from '@/lib/admin/auth';
import { type AdminPlayer, searchSeasonPlayers } from '@/lib/admin/data';
import * as curated from '@/lib/data/curated-edits';
import { requireSameOrigin, SameOriginError } from '@/lib/owner/same-origin';

const messages = {
    'unknown-season': "That season isn't in the database.",
    'no-playoffs': 'This season has no playoffs, so it has no championship roster.',
    'unknown-player': "Some of those players didn't play that season.",
    'unknown-award': "One of those awards doesn't exist.",
    'award-vote-published': "This season's award vote is published, so its winners can't be changed here.",
    'unknown-matchup': 'That playoff game no longer exists. Reload the page.',
    'not-playoff': 'Only playoff games can be corrected here.',
    'not-in-matchup': 'The winner has to be one of the two teams.',
};

// The admin screens refresh after every save, including one whose view refresh failed after it committed.
const refreshingAdmin = async <T>(save: Promise<T>) => {
    try { return await save; }
    finally { revalidatePath('/admin', 'layout'); }
};

export async function login(formData: FormData): Promise<{ error: string } | void> {
    const result = await attemptAdminLogin({
        username: String(formData.get('username') ?? ''),
        password: String(formData.get('password') ?? ''),
        next: String(formData.get('next') ?? '/admin'),
    });
    if (!result.ok) return { error: result.error };
    redirect(result.redirectTo);
}

export async function logout() {
    await requireSameOrigin();
    await endSession();
    redirect('/admin');
}

// Return expected auth refusals as values so Next's production build doesn't replace their messages.
const checkAdmin = async (): Promise<string | null> => {
    try {
        await requireAdmin();
        return null;
    } catch (error) {
        if (error instanceof SameOriginError || error instanceof AdminSessionError) return error.message;
        throw error;
    }
};

export async function findSeasonPlayers(year: number, q: string): Promise<{ players: AdminPlayer[] } | { error: string }> {
    const denied = await checkAdmin();
    if (denied) return { error: denied };
    return { players: await searchSeasonPlayers(year, String(q).slice(0, 60)) };
}

// replaces the season's championship roster with exactly these players
export async function saveRoster(year: number, playerIds: string[]): Promise<{ saved: number } | { error: string }> {
    const denied = await checkAdmin();
    if (denied) return { error: denied };
    const result = await refreshingAdmin(curated.saveRoster(year, playerIds));
    if (!result.ok) return { error: messages[result.reason] };
    return { saved: result.saved };
}

// one winner per award; a null player clears the award for the season
export async function saveAwards(year: number, picks: { award: string; playerId: string | null }[]): Promise<{ saved: number } | { error: string }> {
    const denied = await checkAdmin();
    if (denied) return { error: denied };
    const result = await refreshingAdmin(curated.saveAwards(year, picks));
    if (!result.ok) return { error: messages[result.reason] };
    return { saved: result.saved };
}

// winner: 'score' follows the score, or a franchise id to override it; an empty note with 'score' removes the correction
export async function saveMatchup(year: number, matchupId: number, winner: 'score' | number, note: string): Promise<{ saved: true } | { error: string }> {
    const denied = await checkAdmin();
    if (denied) return { error: denied };
    const result = await refreshingAdmin(curated.saveMatchup(year, matchupId, winner, note));
    if (!result.ok) return { error: messages[result.reason] };
    return { saved: true };
}
