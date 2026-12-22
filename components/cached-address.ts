import { useSyncExternalStore } from 'react';
import { useSearchParams } from 'next/navigation';

// A cached page's HTML can't know what an address's query names, so it holds the defaults, and the browser's first
// render has to match it.
const NO_PARAMS = new URLSearchParams();
const neverChanges = () => () => {};

/**
 * The address's query on a cached page. `ready` is false, and the query empty, in the cached HTML and the render that
 * hydrates it. It is true from the start when a visitor arrives from another page on the site.
 */
export function useCachedAddress() {
    const ready = useSyncExternalStore(neverChanges, () => true, () => false);
    const params = useSearchParams();
    return { ready, params: ready ? params : NO_PARAMS };
}

/**
 * A script for the first child of the element to mark `data-pending` when the address names any of `params`. It runs while
 * the HTML is parsed, before the defaults can be painted. The stylesheet turns the marked element into a placeholder.
 */
export const markPendingScript = (params: readonly string[]) =>
    `if(/[?&](${params.join('|')})=/.test(location.search))document.currentScript.parentElement.dataset.pending=''`;
