import type { Metadata } from 'next';
import RivalryCentre from '@/components/rivalries/rivalry-centre';
import { getRivalryData } from '@/lib/data/rivalries';
import { getSeasonArchive } from '@/lib/data/league';
import { headToHeadMetadata } from '@/lib/page-metadata';
import { compactHistory } from '@/lib/rivalries/compact';

export const metadata: Metadata = headToHeadMetadata();
// Static, so the CDN serves it until the cache tags on its data expire. It is forced because the page reads its address in the browser,
// which would otherwise fail the build without a Suspense boundary, and a boundary would draw the default pair twice.
export const dynamic = 'force-static';

export default async function TeamComparisonPage() {
    const [data, archive] = await Promise.all([getRivalryData(), getSeasonArchive()]);
    if (data.teams.length < 2) return <main className="p-8">Two franchises are needed to compare rivalries.</main>;
    return <RivalryCentre history={compactHistory(data)} availableYears={archive.published.map(season => season.year)} />;
}
