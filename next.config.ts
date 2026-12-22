import { readFileSync } from "node:fs";
import path from "node:path";
import type { NextConfig } from "next";
import { parse } from "yaml";
import { AWARD_CATALOGUE, awardSlug } from "./lib/awards";

const escapeRegex = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const allowPattern = (values: string[]) => `(?:${values.map(escapeRegex).join('|')})`;
// A not-found rewrite's param pattern: any single segment except a known one. On Vercel an in-app navigation reaches
// afterFiles rewrites with an RSC suffix (/player/003fj.rsc, or .prefetch.rsc), so a known param passes with one too.
const unlessKnown = (known: string) => `((?!${known}(?:\\.(?:prefetch\\.)?rsc)?$)[^/]+)`;

const leagueConfig = parse(readFileSync(path.join(process.cwd(), 'league/league.yml'), 'utf8')) as {
  franchises: { id: number; eras: { from: number }[] }[];
  seasons?: Record<string, unknown>;
};
const franchiseIds = leagueConfig.franchises.map(f => String(f.id));
const firstSeason = Math.min(...leagueConfig.franchises.flatMap(f => f.eras.map(e => e.from)));
const lastSeason = Math.max(firstSeason, ...Object.keys(leagueConfig.seasons ?? {}).map(Number).filter(Number.isInteger));
const seasonYears = Array.from({ length: lastSeason - firstSeason + 1 }, (_, i) => String(firstSeason + i));
// findAward ignores apostrophes, so an award's address passes with a straight one, a curly one or none.
const apostrophes = ["'", '%27', '’', '%E2%80%99', ''];
const awardSlugs = [...new Set(AWARD_CATALOGUE.flatMap(award =>
  apostrophes.map(apostrophe => awardSlug(award.name).replace(/'/g, apostrophe))))];

const nextConfig: NextConfig = {
  async headers() {
    return [{ source: '/coachs-corner/media/:path*', headers: [
      { key: 'Cache-Control', value: 'public, max-age=31536000, immutable' },
    ] }];
  },
  async redirects() {
    return [
      { source: '/player/\\*:id\\*', destination: '/player/:id', permanent: true },
      { source: '/player/%2A:id%2A', destination: '/player/:id', permanent: true },
      { source: '/compare', destination: '/compare/players', permanent: true },
      { source: '/demo/rivalries', destination: '/compare/teams', permanent: true },
      { source: '/champions', destination: '/season', permanent: true },
      { source: '/champions/:year', destination: '/season/:year', permanent: true },
    ];
  },
  // Reject unknown or malformed dynamic params before blocking ISR runs, while letting public/ static
  // assets (such as /coachs-corner/coachs_corner_theme.mp3) and static routes (such as /teams/stats)
  // serve normally first. Keeping dynamicParams=true preserves revalidateTag() on prerendered routes.
  async rewrites() {
    return {
      afterFiles: [
        { source: `/player/:id${unlessKnown('[0-9a-z]{5}')}`, destination: '/__not-found' },
        { source: `/teams/:id${unlessKnown(allowPattern(franchiseIds))}`, destination: '/__not-found' },
        { source: `/season/:year${unlessKnown(allowPattern(seasonYears))}`, destination: '/__not-found' },
        { source: `/awards/:award${unlessKnown(allowPattern(awardSlugs))}`, destination: '/__not-found' },
        { source: `/coachs-corner/:slug${unlessKnown('[a-z0-9-]{1,80}')}`, destination: '/__not-found' },
        { source: `/records/game/:id${unlessKnown('-?[1-9][0-9]{0,9}')}`, destination: '/__not-found' },
      ],
    };
  },
  // Link previews read their fonts and art from disk (lib/share/episode-preview.tsx, lib/share/link-preview.tsx);
  // public/ is served from the CDN, not bundled, so each function needs both traced in. A player's preview reads their
  // team's logo when it is a public path rather than an owner's upload; a cancelled season's preview reads the Jagr Cup.
  outputFileTracingIncludes: {
    '/coachs-corner/*/opengraph-image': ['./assets/fonts/archivo/*.ttf', './public/coachs-corner/media/{don,ron}-*-640.*.avif'],
    '/player/*/opengraph-image': ['./assets/fonts/archivo/*.ttf', './public/*logo*.png', './public/logos/*'],
    '/teams/*/opengraph-image': ['./assets/fonts/archivo/*.ttf', './public/*logo*.png', './public/logos/*'],
    '/season/*/opengraph-image': ['./assets/fonts/archivo/*.ttf', './public/*logo*.png', './public/logos/*', './public/trophies/jagr-cup.webp'],
  },
  experimental: { serverActions: { bodySizeLimit: '3mb' } },
  images: { remotePatterns: [{ protocol: 'https', hostname: '*.public.blob.vercel-storage.com', pathname: '/team-logos/**' }] },
};

export default nextConfig;
