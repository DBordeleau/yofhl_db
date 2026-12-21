import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

// The Vercel ignore step decides whether a push deploys. A path excluded by
// mistake stops deploying real changes, and the symptom is a stale site rather
// than a failure, so the list is checked here instead of in production.

const script = readFileSync(join(dirname(fileURLToPath(import.meta.url)), 'vercel-ignore-build.sh'), 'utf8');

/** The pathspecs the script excludes from its `git diff`, in the order they appear. */
const excluded = [...script.matchAll(/':\(exclude(?:,glob)?\)([^']+)'/g)].map(([, spec]) => spec);

test('the script excludes some paths', () => {
    assert.ok(excluded.length > 5, `parsed only ${excluded.length} pathspecs; did the script's shape change?`);
});

test('every path a reader changes is excluded', () => {
    for (const spec of [
        'docs/',
        '.agents/',
        '.claude/',
        '.gitignore',
        '**/*.md',
        'assets/coachs-corner/editorial/',
    ]) {
        assert.ok(excluded.includes(spec), `${spec} should skip the build but is not excluded`);
    }
});

test('no path the site reads is excluded', () => {
    // A build input, or a file next build resolves. Excluding any of these ships
    // a change without rebuilding.
    const buildInputs = [
        'app/', 'lib/', 'components/', 'public/', 'db/', 'league/', 'data/',
        'package.json', 'package-lock.json', 'next.config.ts', 'tsconfig.json',
        'tailwind.config.ts', 'postcss.config.mjs', 'drizzle.config.ts', 'vercel.json',
        'scripts/', 'assets/',
    ];
    for (const input of buildInputs) {
        assert.ok(
            !excluded.includes(input),
            `${input} is a build input and must not be excluded; the site would ship unbuilt`,
        );
    }
});

test('a path under an excluded directory is still narrower than that directory', () => {
    // lib/ and assets/ hold build inputs, so only named subtrees of them may be
    // excluded. This catches ':(exclude)lib/' slipping in beside the goldens.
    for (const spec of excluded) {
        for (const parent of ['lib/', 'assets/', 'scripts/', 'app/']) {
            if (spec === parent) assert.fail(`${spec} excludes a whole build directory`);
        }
    }
    assert.ok(excluded.includes('lib/coachs-corner/goldens/'), 'the goldens should still be excluded');
});

// The script run for real by bash, in a throwaway git repository, as Vercel runs
// it: from the repository root with the base in VERCEL_GIT_PREVIOUS_SHA.

const scriptPath = join(dirname(fileURLToPath(import.meta.url)), 'vercel-ignore-build.sh');

const gitEnv = {
    ...process.env,
    GIT_AUTHOR_NAME: 'Test',
    GIT_AUTHOR_EMAIL: 'test@example.com',
    GIT_COMMITTER_NAME: 'Test',
    GIT_COMMITTER_EMAIL: 'test@example.com',
};

/** A git repository with one commit, removed when the test ends. */
function scratchRepo(t) {
    const dir = mkdtempSync(join(tmpdir(), 'vercel-ignore-build-'));
    t.after(() => rmSync(dir, { recursive: true, force: true }));
    const git = (...args) => execFileSync('git', ['-c', 'commit.gpgsign=false', ...args], {
        cwd: dir, env: gitEnv, encoding: 'utf8',
    }).trim();
    git('init', '-q');
    const commitFile = (path, text) => {
        mkdirSync(join(dir, dirname(path)), { recursive: true });
        writeFileSync(join(dir, path), text);
        git('add', '-A');
        git('commit', '-q', '-m', `Change ${path}`);
        return git('rev-parse', 'HEAD');
    };
    commitFile('lib/league.ts', 'export const league = 1;\n');
    /** The script's exit code against `base`. */
    const ignoreStep = (base) => spawnSync('bash', [scriptPath.replaceAll('\\', '/')], {
        cwd: dir, env: { ...gitEnv, VERCEL_GIT_PREVIOUS_SHA: base }, encoding: 'utf8',
    }).status;
    return { git, commitFile, ignoreStep };
}

test('a redeploy of the commit already deployed builds', (t) => {
    const repo = scratchRepo(t);
    assert.equal(repo.ignoreStep(repo.git('rev-parse', 'HEAD')), 1);
});

test('a push that changes only docs since the base skips the build', (t) => {
    const repo = scratchRepo(t);
    const base = repo.git('rev-parse', 'HEAD');
    repo.commitFile('docs/data.md', 'Notes.\n');
    assert.equal(repo.ignoreStep(base), 0);
});

test('a push that changes a build input since the base builds', (t) => {
    const repo = scratchRepo(t);
    const base = repo.git('rev-parse', 'HEAD');
    repo.commitFile('lib/league.ts', 'export const league = 2;\n');
    assert.equal(repo.ignoreStep(base), 1);
});
