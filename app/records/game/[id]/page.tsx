import { cache } from 'react';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import TeamBadge from '@/components/team-badge';
import { getRecordGame } from '@/lib/records/data';
import { formatFpts, seasonLabel, teamSeasonHref } from '@/lib/league';
import styles from '@/components/records/records.module.css';
import LinkDeferringCompareTeams from '@/components/compare/link-deferring-compare-teams';
import ExploreNext from '@/components/explore-next';
import { getSeasonArchive } from '@/lib/data/league';
import { teamComparisonHref } from '@/lib/compare/state';
import { matchupRecordMetadata } from '@/lib/page-metadata';

// Generate each URL on first visit, then cache it until league data invalidates
// it. New matchup records remain available without a new deployment.
export function generateStaticParams() { return []; }
// One day, set explicitly: app/player/[ID]/page.tsx says why.
export const revalidate = 86400;

const loadRecordGame = cache(getRecordGame);

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }) {
    const found = await loadRecordGame((await params).id);
    return matchupRecordMetadata(found?.game ?? null);
}

export default async function RecordGame({ params }: { params: Promise<{ id: string }> }) {

    const { id } = await params;
    const found = await loadRecordGame(id);
    if (!found) notFound();
    const { source, game, week, format } = found;
    const season = (await getSeasonArchive()).published.find(row => row.year === game.year);
    const sides = [{ id: game.away, name: game.awayName, points: game.awayScore }, { id: game.home, name: game.homeName, points: game.homeScore }];
    const scores = source.games.filter(g => g.year === game.year && g.round === game.round).flatMap(g => [{ id: g.away, name: g.awayName, points: g.awayScore }, { id: g.home, name: g.homeName, points: g.homeScore }]).sort((a, b) => b.points - a.points);
    const date = (value: string) => new Intl.DateTimeFormat('en-CA', { month: 'short', day: 'numeric', timeZone: 'UTC' }).format(new Date(`${value}T12:00:00Z`));
    return <main className={styles.evidence}>
        <Link className={styles.back} href={`/records?category=matchups&format=${format}`}>← Record book</Link>
        <div className={styles.scoreboard}>
            <p>{seasonLabel(game.year)} · Period {game.round}{week ? ` · ${date(week.start)} – ${date(week.end)}` : ''}</p>
            <div className={styles.scoreTeams}>{sides.map((side, index) => {
                const team = source.teams.find(t => t.ID === side.id);
                return <div key={side.id}><TeamBadge logo={team?.LogoUrl ?? null} abbreviation={team?.Abbreviation ?? null} teamName={side.name} size={80} ring="none" />
                    {index === 0 ? <h1>{side.name}</h1> : <h2>{side.name}</h2>}<strong className={game.winner === side.id ? styles.winner : undefined}>{formatFpts(side.points)}</strong></div>;
            })}</div>
            <div className={styles.scoreLinks}><LinkDeferringCompareTeams href={teamComparisonHref(game.away, game.home)}>Head-to-head history ↗</LinkDeferringCompareTeams><Link href={teamSeasonHref(game.year, game.winner ?? game.away)}>Season standings ↗</Link></div>
        </div>
        <table className={styles.periodTable}><caption>That period around the league</caption><thead><tr><th scope="col">#</th><th scope="col">Team</th><th scope="col">FPts</th></tr></thead><tbody>{scores.map(side => <tr key={side.id} className={sides.some(s => s.id === side.id) ? styles.selectedGame : undefined}><td>{scores.findIndex(s => s.points === side.points) + 1}</td><th scope="row"><Link href={teamSeasonHref(game.year, side.id)}>{side.name}</Link></th><td>{formatFpts(side.points)}</td></tr>)}</tbody></table>
        <ExploreNext currentHref={`/records/game/${game.id}`} links={[
            ...sides.map(side => ({ href: `/teams/${side.id}`, title: side.name, reason: 'Explore this franchise’s history' })),
            { href: teamComparisonHref(game.away, game.home), title: 'Compare these teams', reason: 'Their complete head-to-head record' },
            season ? { href: `/season/${season.year}`, title: seasonLabel(season.year), reason: 'See the season around this matchup' } : null,
        ]} />
    </main>;
}
