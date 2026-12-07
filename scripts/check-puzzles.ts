// Checks the bundled official puzzles, the share-link format and the rule
// sandbox. Run with: npm run check:puzzles
import { OFFICIAL_PUZZLES } from '../src/lib/puzzles';
import { createPuzzleLink, readPuzzleLink, validatePuzzle, PuzzleDraft } from '../src/lib/puzzleLink';
import { executeCodeSafely } from '../src/utils/sandbox';
import { createSlab } from '../src/components/Slab';

let failures = 0;
const fail = (msg: string) => { failures++; console.error(`FAIL ${msg}`); };

async function checkSandbox() {
  const slab = createSlab();
  const cases: Array<[string, string, (r: Awaited<ReturnType<typeof executeCodeSafely>>) => boolean]> = [
    ['plain rule', 'return Object.keys(slab.groups).length > 0;', r => r.success && r.result === true],
    ['no fetch', 'return typeof fetch === "undefined";', r => r.success && r.result === true],
    ['no window/self/localStorage', 'return [typeof window, typeof self, typeof localStorage, typeof indexedDB, typeof importScripts].every(t => t === "undefined");', r => r.success && r.result === true],
    ['no timers', 'return typeof setTimeout === "undefined";', r => r.success && r.result === true],
    ['infinite loop stopped', 'while (true) {}', r => !r.success],
    ['memory bomb stopped', 'const a = []; while (true) a.push(new Array(1e6).fill(1));', r => !r.success],
    ['deep recursion stopped', 'const f = () => f(); return f();', r => !r.success],
    ['deeply nested JSON stopped', 'return JSON.parse("[".repeat(100000));', r => !r.success],
    ['sandbox recovers after a crash', 'return 1 + 1 === 2;', r => r.success && r.result === true],
    ['normal recursion allowed', 'function g(n) { return n ? g(n - 1) + 1 : 0; } return g(300) === 300;', r => r.success && r.result === true],
    ['Math.random blocked', 'return Math.random() > 2;', r => !r.success],
    ['Date blocked', 'return typeof Date === "undefined";', r => r.success && r.result === true],
    ['syntax error reported', 'return (', r => !r.success],
  ];
  for (const [name, code, ok] of cases) {
    const started = Date.now();
    const r = await executeCodeSafely(code, slab, 500);
    if (!ok(r)) fail(`sandbox: ${name} -> ${JSON.stringify(r)}`);
    // Without a worker (Node), a single slow built-in can overrun; the browser kills it.
    if (Date.now() - started > 10000) fail(`sandbox: ${name} took ${Date.now() - started}ms`);
  }
  console.log('sandbox checks done');
}

async function checkOfficial() {
  const sizes: number[] = [];
  for (const p of OFFICIAL_PUZZLES) {
    const draft: PuzzleDraft = {
      name: p.name,
      rule_description: p.rule_description,
      difficulty: p.difficulty ?? 1,
      colors: p.colors,
      evaluate_fn: p.evaluate_fn,
      shown_examples: p.shown_examples,
      hidden_examples: p.hidden_examples,
    };
    const v = await validatePuzzle(draft);
    if (!v.ok) { fail(`official "${p.name}" invalid: ${v.errors.join('; ')}`); continue; }

    const link = await createPuzzleLink(draft);
    if (!link.ok) { fail(`official "${p.name}" link: ${link.errors.join('; ')}`); continue; }
    const fragment = link.url.slice(link.url.indexOf('#'));
    sizes.push(link.url.length);
    const back = await readPuzzleLink(fragment);
    const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
    const norm = (slabs: any[]) => slabs.map(s => ({ grid: s.grid, colors: s.colors.map((c: string[] | null) => c || []) }));
    if (back.id !== link.puzzle.id || back.evaluate_fn !== p.evaluate_fn || back.name !== p.name ||
        !same(back.shown_examples, norm(p.shown_examples)) || !same(back.hidden_examples, norm(p.hidden_examples))) {
      fail(`official "${p.name}" did not round-trip through a link`);
    }
  }
  sizes.sort((a, b) => a - b);
  console.log(`${OFFICIAL_PUZZLES.length} official puzzles valid; link length median ${sizes[sizes.length >> 1]}, max ${sizes[sizes.length - 1]}`);
}

async function checkBadLinks() {
  const bad = ['', '#', '#v2.abc', '#v1.!!!', '#v1.AAAA', '#v1.' + 'A'.repeat(20000)];
  for (const f of bad) {
    try { await readPuzzleLink(f); fail(`bad link accepted: ${f.slice(0, 20)}`); } catch { /* expected */ }
  }
  // A real link whose rule is constant must be rejected.
  const p = OFFICIAL_PUZZLES[0];
  const constant = await validatePuzzle({
    name: 'x', difficulty: 1, evaluate_fn: 'return true;',
    shown_examples: p.shown_examples, hidden_examples: p.hidden_examples,
  });
  if (constant.ok) fail('constant rule accepted');
  console.log('bad link checks done');
}

await checkSandbox();
await checkOfficial();
await checkBadLinks();
if (failures) { console.error(`${failures} failure(s)`); process.exit(1); }
console.log('all checks passed');
