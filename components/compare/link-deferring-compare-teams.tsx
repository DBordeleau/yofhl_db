'use client';

import type { ComponentPropsWithoutRef } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';

type Props = Omit<ComponentPropsWithoutRef<typeof Link>, 'href'> & { href: string };

/**
 * A link that may go to Compare teams. That page carries every pair's history, so a link to it downloads nothing until
 * a visitor points at, focuses or touches it. A link to any other page is a plain `Link` and keeps its own `prefetch`.
 */
export default function LinkDeferringCompareTeams(props: Props) {
    const router = useRouter();
    const { href, onMouseEnter, onFocus, onTouchStart } = props;
    if (href.split(/[?#]/, 1)[0] !== '/compare/teams') return <Link {...props} />;

    // router.prefetch makes a full prefetch, which the click reuses. Link's default one ignores the query, so the click
    // would download the page again. Repeated calls for one address reuse the first download.
    const prefetch = () => router.prefetch(href);
    return <Link {...props} prefetch={false}
        onMouseEnter={event => { onMouseEnter?.(event); prefetch(); }}
        onFocus={event => { onFocus?.(event); prefetch(); }}
        onTouchStart={event => { onTouchStart?.(event); prefetch(); }} />;
}
