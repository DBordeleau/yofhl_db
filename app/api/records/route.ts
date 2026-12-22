import { NextRequest } from 'next/server';
import { publicJson } from '@/lib/public-json';
import { getRecords } from '@/lib/records/data';
import { parseRecordFilter } from '@/lib/records/filter';

// GET /api/records?team=5&format=weekly or ?position=C&stat=goals: the record book's rankings under a filter
export async function GET(request: NextRequest) {
    return publicJson(await getRecords(parseRecordFilter(request.nextUrl.searchParams)));
}
