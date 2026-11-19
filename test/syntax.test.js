// A check that every JavaScript file in the project parses (there is no linter installed): node --check on each one.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, statSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';

const root = fileURLToPath(new URL('..', import.meta.url));
const walk = (dir) =>
  readdirSync(dir).flatMap((n) => {
    const p = join(dir, n);
    return statSync(p).isDirectory() ? (n === 'node_modules' || n.startsWith('.') ? [] : walk(p)) : /\.(m?js|cjs)$/.test(n) ? [p] : [];
  });

test('every .js, .mjs and .cjs file in the project is valid JavaScript', () => {
  const files = walk(root);
  assert.ok(files.length > 100, `found only ${files.length} files`);
  const bad = [];
  for (const f of files) {
    try {
      execFileSync(process.execPath, ['--check', f], { stdio: 'pipe' });
    } catch (e) {
      bad.push(
        `${f.slice(root.length)}: ${
          String(e.stderr)
            .split('\n')
            .find((l) => /Error/.test(l)) ?? 'syntax error'
        }`,
      );
    }
  }
  assert.deepEqual(bad, []);
});
