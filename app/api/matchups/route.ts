import { NextResponse } from 'next/server';
import { getWeekScores } from '@/lib/fantrax/live-season';
import { publicJson } from '@/lib/public-json';

// The home page's other weeks, so it allows a stale season as that page does.
export async function GET(request: Request) {
    const raw = new URL(request.url).searchParams.get('period');
    if (!raw || !/^\d{1,3}$/.test(raw) || Number(raw) < 1) return NextResponse.json({ error: 'Invalid scoring period' }, { status: 400 });
    try {
        return publicJson({ scores: await getWeekScores(Number(raw), { allowStale: true }) });
    } catch (error) {
        return NextResponse.json({ error: error instanceof RangeError ? 'Unknown scoring period' : 'Scores temporarily unavailable' }, { status: error instanceof RangeError ? 404 : 503 });
    }
}
