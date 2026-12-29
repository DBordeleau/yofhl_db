import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import ShowPage from '@/components/coachs-corner/show-page';
import { episodeFrom } from '@/lib/coachs-corner/episode';
import { episodeMetadata } from '@/lib/coachs-corner/episode-metadata';
import { getPublishedEpisode, getPublishedEpisodes, getStudioBanners, getEpisodePlayers, getEpisodeTeams } from '@/lib/data/coachs-corner';

type Props = { params: Promise<{ slug: string }> };

// Generate each URL on first visit, then cache it until publication invalidates
// it. New episode slugs remain available without a new deployment.
export function generateStaticParams() { return []; }
// One day, set explicitly: app/player/[ID]/page.tsx says why.
export const revalidate = 86400;

export async function generateMetadata({ params }: Props): Promise<Metadata> {
    const episode = await getPublishedEpisode((await params).slug);
    if (!episode) return { title: "Coach's Corner · YOFHL" };
    return episodeMetadata(episode, episodeFrom(episode.script, { slug: episode.slug }));
}

export default async function CoachsCornerEpisode({ params }: Props) {
    const { slug } = await params;
    const [episode, episodes] = await Promise.all([getPublishedEpisode(slug), getPublishedEpisodes()]);
    if (!episode) notFound();
    // the share card, pull quote and player refs read this; the player compiles the same script in the browser
    const compiled = episodeFrom(episode.script, { slug: episode.slug });
    // the teams it aired with: its team snapshot, or the live list for an episode published before snapshots
    const [players, teams, banners] = await Promise.all([getEpisodePlayers(episode, compiled), getEpisodeTeams(episode), getStudioBanners()]);
    return <ShowPage episode={episode} compiled={compiled} episodes={episodes} teams={teams} players={players} banners={banners} />;
}
