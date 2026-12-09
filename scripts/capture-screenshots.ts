// Capture App Store screenshots of the app in headless Chrome.
//
//   npm run screenshots:capture            # all scenes, iPhone + iPad
//   npm run screenshots:capture -- home    # only scenes whose name matches
//
// Starts the Vite dev server if nothing is listening on :1420, seeds some
// progress into localStorage so the screens look lived-in, and writes PNGs to
// screenshots/<device>/NN-<scene>.png. The numeric prefix is the order they
// appear in the App Store listing (see upload-screenshots.ts).

import { spawn, type ChildProcess } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const ROOT = join(import.meta.dirname, '..');
const OUT = join(ROOT, 'screenshots');
const BASE = 'http://localhost:1420';
const CHROME = process.env.CHROME_PATH ?? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';

// App Store display types and the CSS viewport x scale that produces them.
export const DEVICES = {
  iphone: { width: 414, height: 896, scale: 3, mobile: true },   // 1242x2688, APP_IPHONE_65
  ipad: { width: 1032, height: 1376, scale: 2, mobile: true },   // 2064x2752, APP_IPAD_PRO_3GEN_129
} as const;

// How many puzzles (in play order) to mark solved before capturing.
const SOLVED = 9;
// The puzzle shown mid-game, the extra slabs (other puzzles' examples) already
// tried on it, and which of its slabs to open on the board.
const PLAYING = 10;
const PLAYING_BORROW = [3, 7, 20, 26];
const PLAYING_SHOW = 1;

type Scene = { name: string; path: string; after?: string };
const SCENES: Scene[] = [
  { name: 'home', path: '/' },
  // Load a played-in slab into the editor so the board isn't blank.
  { name: 'puzzle', path: `/puzzle/${PLAYING}`, after: `document.querySelectorAll('[title="Click to edit in SlabMaker"]')[${PLAYING_SHOW}]?.click()` },
  { name: 'all-puzzles', path: '/archive' },
  { name: 'make-a-puzzle', path: '/create' },
  { name: 'tutorial', path: '/tutorial' },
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

// ---------------------------------------------------------------- main

async function main() {
  const filter = process.argv[2];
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
      localStorage.setItem('slab.progress.v1', JSON.stringify(store));
    })()`);

    for (const [device, m] of Object.entries(DEVICES)) {
      mkdirSync(join(OUT, device), { recursive: true });
      await cdp.send('Emulation.setDeviceMetricsOverride', {
        width: m.width, height: m.height, deviceScaleFactor: m.scale, mobile: m.mobile,
      });
      await cdp.send('Emulation.setTouchEmulationEnabled', { enabled: true });

      for (const [i, scene] of SCENES.entries()) {
        if (!scenes.includes(scene)) continue;
        await cdp.send('Page.navigate', { url: BASE + scene.path });
        await waitFor(() => cdp.eval(`document.readyState === 'complete' && !!document.querySelector('#root')?.children.length`), scene.name);
        // The App Store badge only shows on the web build, never in the app.
        await cdp.eval(`document.head.insertAdjacentHTML('beforeend',
          '<style>a[href*="apps.apple.com"]{display:none!important}</style>')`);
        await sleep(500);
        if (scene.after) await cdp.eval(scene.after);
        await cdp.eval(`document.fonts.ready.then(() => true)`);
        await sleep(1200); // let animations settle
        const { data } = await cdp.send('Page.captureScreenshot', { format: 'png' });
        const file = join(OUT, device, `${String(i + 1).padStart(2, '0')}-${scene.name}.png`);
        writeFileSync(file, Buffer.from(data, 'base64'));
        console.log(`${device}: ${file}`);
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
