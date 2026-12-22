import RecordBook from '@/components/records/record-book';
import { getRecordBook } from '@/lib/records/data';
import { RECORD_BOOK_DESCRIPTION } from '@/lib/page-metadata';
import { pageMetadata } from '@/lib/site-metadata';

// Static, so the CDN serves it. The browser reads the address and loads filtered records from /api/records.
export const dynamic = 'force-static';
// League edits and live season refreshes expire it through their cache tags. The timer is for a render that found the live season unavailable.
export const revalidate = 300;
export const metadata = pageMetadata({ path: '/records', name: 'Record book', description: RECORD_BOOK_DESCRIPTION });

export default async function RecordsPage() {
    return <RecordBook book={await getRecordBook()} />;
}
