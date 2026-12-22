import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { dirname, join, relative, sep } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

// A loading.tsx at or above a page that calls notFound() wraps that page in a
// Suspense boundary. Next streams the skeleton with HTTP 200 before notFound()
// runs, turning missing dynamic-route params into cached soft 404s.

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const appDir = join(root, 'app');

const PAGE = /^page\.(ts|tsx|js|jsx)$/;
const LOADING = /^loading\.(ts|tsx|js|jsx)$/;
const NOT_FOUND_CALL = /\bnotFound\s*\(/;

function walk(dir, found = { pages: [], loadings: new Map() }) {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
        const full = join(dir, entry.name);
        if (entry.isDirectory()) walk(full, found);
        else if (PAGE.test(entry.name)) found.pages.push(full);
        else if (LOADING.test(entry.name)) found.loadings.set(dir, full);
    }
    return found;
}

const rel = (file) => relative(root, file).split(sep).join('/');

test('no loading.tsx sits at or above a page that calls notFound()', () => {
    const { pages, loadings } = walk(appDir);
    const conflicts = [];
    for (const page of pages) {
        if (!NOT_FOUND_CALL.test(readFileSync(page, 'utf8'))) continue;
        let dir = dirname(page);
        while (true) {
            const loading = loadings.get(dir);
            if (loading) conflicts.push(`${rel(loading)} sits above ${rel(page)}`);
            if (dir === appDir) break;
            dir = dirname(dir);
        }
    }
    assert.deepEqual(conflicts, [], `Loading boundaries above notFound() turn 404s into HTTP 200:\n${conflicts.join('\n')}`);
});
