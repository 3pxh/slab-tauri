// Capture App Store screenshots of the app in headless Chrome.
//
//   npm run screenshots:capture              # all scenes, iPhone + iPad
//   npm run screenshots:capture -- home      # only scenes whose name matches
//   npm run screenshots:capture -- --review  # also iPad landscape / 11" (not uploaded)
//
// Starts the Vite dev server if nothing is listening on :1420 and seeds some
// progress into localStorage so the screens look lived-in. Each scene is
// captured as-is to screenshots/raw/<device>/, then placed in a store frame
// with a caption above it and written to screenshots/<device>/NN-<scene>.png.
// The numeric prefix is the order in the App Store listing
// (see upload-screenshots.ts, which uploads only the framed images).

import { spawn, type ChildProcess } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const ROOT = join(import.meta.dirname, '..');
const OUT = join(ROOT, 'screenshots');
const BASE = 'http://localhost:1420';
const CHROME = process.env.CHROME_PATH ?? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const OFFICIAL: { name: string; publish_date: string; difficulty?: number }[] =
  JSON.parse(readFileSync(join(ROOT, 'src/data/officialPuzzles.json'), 'utf8'));
// Puzzle numbers in play order (same order as src/lib/puzzles.ts), looked up by
// name so the scenes stay the same when puzzles are added.
const PLAY_ORDER = OFFICIAL.slice()
  .sort((a, b) => a.publish_date.localeCompare(b.publish_date))
  .sort((a, b) => (a.difficulty ?? 1) - (b.difficulty ?? 1))
  .map(p => p.name);
const numberOf = (name: string) => {
  const i = PLAY_ORDER.indexOf(name);
  if (i < 0) throw new Error(`No official puzzle named ${name}`);
  return i + 1;
};

// App Store display types and the CSS viewport x scale that produces them.
export const DEVICES = {
  iphone: { width: 414, height: 896, scale: 3, mobile: true },   // 1242x2688, APP_IPHONE_65
  ipad: { width: 1032, height: 1376, scale: 2, mobile: true },   // 2064x2752, APP_IPAD_PRO_3GEN_129
} as const;

// Extra sizes for checking layouts by eye; upload-screenshots.ts ignores them.
const REVIEW_DEVICES = {
  'review-ipad-landscape': { width: 1376, height: 1032, scale: 1, mobile: true },
  'review-ipad-11': { width: 820, height: 1180, scale: 1, mobile: true },
};

// The puzzle shown mid-game, the extra slabs (other puzzles' examples) already
// tried on it, and which of its slabs to open on the board.
const PLAYING = numberOf('Flow');
const PLAYING_BORROW = ['Pajitnov', 'MAGNETS', 'Eminence', 'Royal Guard'].map(numberOf);
const PLAYING_SHOW = 1;
// The puzzle shown partway through a guess round.
const GUESSING = numberOf('Snap!');
// Every puzzle before the one being played is marked solved, so it's "up next".
const SOLVED = PLAYING - 1;

// Fill a React-controlled field so React sees the change.
const FILL = `const fill = (sel, v) => { const el = document.querySelector(sel); if (!el) return;
  Object.getOwnPropertyDescriptor(Object.getPrototypeOf(el), 'value').set.call(el, v);
  el.dispatchEvent(new Event('input', { bubbles: true })); };`;

type Scene = { name: string; path: string; after?: string; title: string; subtitle: string; bg: string; fg?: string };
// In listing order: the hook first, then how it plays, then what else is in it.
const SCENES: Scene[] = [
  {
    name: 'puzzle', path: `/puzzle/${PLAYING}`,
    // Load a played-in slab into the editor so the board isn't blank.
    after: `document.querySelectorAll('[title="Click to edit in SlabMaker"]')[${PLAYING_SHOW}]?.click()`,
    title: 'Can you crack the secret rule?',
    subtitle: 'Play scientist: form a hypothesis, test it, and solve the mystery.',
    bg: '#3B82F6',
  },
  {
    name: 'guess', path: `/puzzle/${GUESSING}`,
    title: 'Then prove it',
    subtitle: 'Test your predictions in new situations. Get them all right to win.',
    bg: '#A855F7',
  },
  {
    name: 'all-puzzles', path: '/archive',
    title: '100+ hand\u2011crafted puzzles',
    subtitle: 'From only somewhat difficult warm-ups to expert head-scratchers.',
    bg: '#F97316',
  },
  {
    name: 'make-a-puzzle', path: '/create',
    after: `${FILL}
      fill('input[placeholder^="e.g. Raindrop"]', 'Blue Twins');
      fill('textarea[placeholder^="e.g. There must"]', 'There must be a blue piece with exactly 2 cells.');`,
    title: 'Make your own',
    subtitle: 'Invent a rule, share a link, and stump your friends.',
    bg: '#22C55E',
  },
  {
    name: 'tutorial', path: '/tutorial',
    title: 'Learn by playing',
    subtitle: 'A hands-on practice puzzle shows you the ropes.',
    bg: '#14B8A6',
  },
  {
    name: 'home', path: '/',
    title: 'Free forever. No ads.',
    subtitle: 'No account, no analytics, no data collected. Plays offline, even on an airplane.',
    bg: '#FACC15', fg: '#422006',
  },
];

// ---------------------------------------------------------------- CDP plumbing

class Cdp {
  private id = 0;
  private pending = new Map<number, { resolve: (v: any) => void; reject: (e: Error) => void }>();
  private constructor(private ws: WebSocket) {
    ws.addEventListener('message', ev => {
      const msg = JSON.parse(String(ev.data));
      const p = msg.id && this.pending.get(msg.id);
      if (!p) return;
      this.pending.delete(msg.id);
      msg.error ? p.reject(new Error(msg.error.message)) : p.resolve(msg.result);
    });
  }
  static async connect(url: string) {
    const ws = new WebSocket(url);
    await new Promise((res, rej) => { ws.addEventListener('open', res); ws.addEventListener('error', rej); });
    return new Cdp(ws);
  }
  send(method: string, params: object = {}): Promise<any> {
    const id = ++this.id;
    this.ws.send(JSON.stringify({ id, method, params }));
    return new Promise((resolve, reject) => this.pending.set(id, { resolve, reject }));
  }
  async eval(expression: string) {
    const r = await this.send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
    if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description ?? r.exceptionDetails.text);
    return r.result.value;
  }
  close() { this.ws.close(); }
}

const sleep = (ms: number) => new Promise(r => setTimeout(r, ms));

async function waitFor<T>(fn: () => Promise<T | undefined | null | false>, what: string, ms = 30000): Promise<T> {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    try { const v = await fn(); if (v) return v; } catch { /* not ready */ }
    await sleep(250);
  }
  throw new Error(`Timed out waiting for ${what}`);
}

async function serverUp() {
  try { return (await fetch(BASE)).ok; } catch { return false; }
}

// ---------------------------------------------------------------- framing

const escapeHtml = (s: string) => s.replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]!));

/** A store frame: caption on a colored background, the app screen below it running off the bottom. */
function frameHtml(scene: Scene, png: string, w: number, h: number) {
  const tablet = w >= 700;
  const titleSize = tablet ? 64 : 34;
  const subSize = tablet ? 28 : 17;
  const shotWidth = Math.round(w * (tablet ? 0.86 : 0.84));
  const top = Math.round(h * (tablet ? 0.18 : 0.215));
  const radius = tablet ? 28 : 26;
  const gap = tablet ? 36 : 22;
  // The screen starts at the same height on every slide unless a long caption needs more room.
  return `<!DOCTYPE html><html><head><meta name="viewport" content="width=device-width, initial-scale=1"><style>
    html, body { margin: 0; width: ${w}px; height: ${h}px; overflow: hidden; }
    body { background: ${scene.bg}; font-family: -apple-system, 'SF Pro Display', system-ui, sans-serif; color: ${scene.fg ?? '#fff'};
      display: flex; flex-direction: column; align-items: center; }
    .cap { box-sizing: border-box; width: 100%; min-height: ${top - gap}px; padding: ${Math.round(h * 0.05)}px ${tablet ? 72 : 24}px 0; text-align: center; }
    h1 { margin: 0; font-size: ${titleSize}px; font-weight: 800; letter-spacing: -0.02em; line-height: 1.08; text-wrap: balance; }
    p { margin: ${tablet ? 18 : 10}px auto 0; max-width: ${tablet ? 880 : 340}px; font-size: ${subSize}px; line-height: 1.3; font-weight: 500; opacity: 0.9; text-wrap: balance; }
    img { flex-shrink: 0; margin-top: ${gap}px; width: ${shotWidth}px;
      border-radius: ${radius}px; box-shadow: 0 ${tablet ? 24 : 14}px ${tablet ? 60 : 36}px rgba(0,0,0,0.28);
      outline: ${tablet ? 10 : 7}px solid rgba(255,255,255,0.18); }
  </style></head><body>
    <div class="cap"><h1>${escapeHtml(scene.title)}</h1><p>${escapeHtml(scene.subtitle)}</p></div>
    <img src="data:image/png;base64,${png}">
  </body></html>`;
}

// ---------------------------------------------------------------- main

async function main() {
  const args = process.argv.slice(2);
  const filter = args.find(a => !a.startsWith('--'));
  const devices = { ...DEVICES, ...(args.includes('--review') ? REVIEW_DEVICES : {}) };
  const scenes = SCENES.filter(s => !filter || s.name.includes(filter));

  let vite: ChildProcess | undefined;
  if (!(await serverUp())) {
    vite = spawn('npx', ['vite', '--port', '1420', '--strictPort'], { cwd: ROOT, stdio: 'ignore' });
    await waitFor(serverUp, 'vite dev server');
  }

  const profile = mkdtempSync(join(tmpdir(), 'slab-shots-'));
  const chrome = spawn(CHROME, [
    '--headless=new', '--remote-debugging-port=9333', `--user-data-dir=${profile}`,
    '--no-first-run', '--hide-scrollbars', '--force-color-profile=srgb', 'about:blank',
  ], { stdio: 'ignore' });

  try {
    const targets: any[] = await waitFor(
      async () => (await fetch('http://127.0.0.1:9333/json')).json(), 'chrome');
    const page = targets.find(t => t.type === 'page');
    const cdp = await Cdp.connect(page.webSocketDebuggerUrl);
    await cdp.send('Page.enable');
    await cdp.send('Runtime.enable');

    // Seed state once: localStorage is shared by every page on the origin.
    await cdp.send('Page.navigate', { url: BASE + '/about' });
    await waitFor(() => cdp.eval(`document.readyState === 'complete'`), 'first load');
    await cdp.eval(`(async () => {
      localStorage.clear();
      localStorage.setItem('slab_welcome_screen_seen', 'true');
      const { OFFICIAL_PUZZLES } = await import('/src/lib/puzzles.ts');
      const now = new Date().toISOString();
      const store = {};
      for (const p of OFFICIAL_PUZZLES.slice(0, ${SOLVED})) {
        store[p.id] = { puzzle_id: p.id, trophies: 1, attempts: 1, last_played_at: now,
          completed_at: now, updated_at: now, custom_data: { hasWon: true, remainingGuesses: 2 } };
      }
      const playing = OFFICIAL_PUZZLES[${PLAYING} - 1];
      const borrowed = ${JSON.stringify(PLAYING_BORROW)}.map(n => OFFICIAL_PUZZLES[n - 1].shown_examples[0]);
      store[playing.id] = { puzzle_id: playing.id, trophies: 0, attempts: 1, last_played_at: now, updated_at: now,
        custom_data: { savedSlabs: [...playing.shown_examples, ...borrowed], remainingGuesses: 3 } };
      const guessing = OFFICIAL_PUZZLES[${GUESSING} - 1];
      store[guessing.id] = { puzzle_id: guessing.id, trophies: 0, attempts: 0, last_played_at: now, updated_at: now,
        custom_data: { savedSlabs: guessing.shown_examples, remainingGuesses: 3,
          isInIndividualGuessMode: true, slabsToGuess: guessing.hidden_examples.slice(0, 5),
          currentGuessIndex: 3, guessCorrectCount: 3, guessIncorrectCount: 0, lastGuessResult: null } };
      localStorage.setItem('slab.progress.v1', JSON.stringify(store));
    })()`);

    const { frameTree } = await cdp.send('Page.getFrameTree');
    for (const [device, m] of Object.entries(devices)) {
      const framed = device in DEVICES;
      mkdirSync(join(OUT, 'raw', device), { recursive: true });
      if (framed) mkdirSync(join(OUT, device), { recursive: true });
      await cdp.send('Emulation.setDeviceMetricsOverride', {
        width: m.width, height: m.height, deviceScaleFactor: m.scale, mobile: m.mobile,
      });
      await cdp.send('Emulation.setTouchEmulationEnabled', { enabled: true });

      for (const [i, scene] of SCENES.entries()) {
        if (!scenes.includes(scene)) continue;
        const file = `${String(i + 1).padStart(2, '0')}-${scene.name}.png`;

        await cdp.send('Page.navigate', { url: BASE + scene.path });
        await waitFor(() => cdp.eval(`document.readyState === 'complete' && !!document.querySelector('#root')?.children.length`), scene.name);
        // The App Store badge only shows on the web build, never in the app.
        await cdp.eval(`document.head.insertAdjacentHTML('beforeend',
          '<style>a[href*="apps.apple.com"]{display:none!important}</style>')`);
        await sleep(500);
        if (scene.after) await cdp.eval(scene.after);
        await cdp.eval(`document.fonts.ready.then(() => true)`);
        await sleep(1200); // let animations settle
        const { data: raw } = await cdp.send('Page.captureScreenshot', { format: 'png' });
        writeFileSync(join(OUT, 'raw', device, file), Buffer.from(raw, 'base64'));
        if (!framed) { console.log(`${device}: ${join(OUT, 'raw', device, file)}`); continue; }

        await cdp.send('Page.navigate', { url: 'about:blank' });
        await waitFor(() => cdp.eval(`location.href === 'about:blank' && document.readyState === 'complete'`), 'blank page');
        await cdp.send('Page.setDocumentContent', { frameId: frameTree.frame.id, html: frameHtml(scene, raw, m.width, m.height) });
        await cdp.eval(`Promise.all([document.fonts.ready, ...[...document.images].map(i => i.decode())]).then(() => true)`);
        const { data } = await cdp.send('Page.captureScreenshot', { format: 'png' });
        writeFileSync(join(OUT, device, file), Buffer.from(data, 'base64'));
        console.log(`${device}: ${join(OUT, device, file)}`);
      }
    }
    cdp.close();
  } finally {
    const exited = new Promise(r => chrome.once('exit', r));
    chrome.kill();
    vite?.kill();
    await Promise.race([exited, sleep(5000)]);
    rmSync(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  }
}

main().catch(err => { console.error(err); process.exit(1); });
