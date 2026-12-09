// Merges edits made in the Mac app's level review back into the bundled puzzles.
//
//   npx tsx scripts/apply-level-review.ts [path/to/level-review.json] [--dry-run]
//
// The default path is where the Mac app writes it. Only levels marked edited
// change: name, rule description, rule, difficulty, shown and guess slabs go
// into src/data/officialPuzzles.json, and the set-aside slabs become the
// level's spares in src/data/levelReviewSpares.json. Run
// `npm run check:puzzles` afterwards.
import fs from 'fs';
import os from 'os';
import path from 'path';

const args = process.argv.slice(2);
const dryRun = args.includes('--dry-run');
const file = args.find(a => !a.startsWith('--')) ??
  path.join(os.homedir(), 'Library/Application Support/com.hoqqanen.slab/level-review.json');

const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const puzzlesPath = path.join(root, 'src/data/officialPuzzles.json');
const sparesPath = path.join(root, 'src/data/levelReviewSpares.json');

const review = JSON.parse(fs.readFileSync(file, 'utf8'));
if (review.format !== 'slab-level-review-v1') throw new Error(`${file} is not a level review export`);
const puzzles = JSON.parse(fs.readFileSync(puzzlesPath, 'utf8'));
const spares = JSON.parse(fs.readFileSync(sparesPath, 'utf8'));

console.log(`Review exported ${review.exported_at} from ${file}`);
let changed = 0;
for (const level of review.levels) {
  const p = puzzles.find((x: any) => x.id === level.id);
  if (!p) { console.warn(`  ! ${level.name}: no bundled puzzle with id ${level.id}, skipped`); continue; }
  if (!level.edited) continue;
  const fields: string[] = [];
  const set = (key: string, value: unknown) => {
    if (JSON.stringify(p[key]) !== JSON.stringify(value)) { fields.push(key); p[key] = value; }
  };
  set('name', level.name);
  set('rule_description', level.rule_description);
  set('evaluate_fn', level.evaluate_fn);
  set('difficulty', level.difficulty);
  set('shown_examples', level.shown_examples);
  set('hidden_examples', level.hidden_examples);
  if (JSON.stringify(spares[level.id]) !== JSON.stringify(level.spares)) { fields.push('spares'); spares[level.id] = level.spares; }
  if (fields.length) { changed++; console.log(`  ${level.bundled_name}${level.name !== level.bundled_name ? ` -> ${level.name}` : ''}: ${fields.join(', ')}`); }
}
if (!changed) console.log('  No changes.');
else if (dryRun) console.log(`${changed} levels would change (dry run, nothing written).`);
else {
  fs.writeFileSync(puzzlesPath, JSON.stringify(puzzles));
  fs.writeFileSync(sparesPath, JSON.stringify(spares));
  console.log(`${changed} levels updated. Now run: npm run check:puzzles`);
}
