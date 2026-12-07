// Sandboxed execution of puzzle rules.
//
// Rules are arbitrary JavaScript and can come from anyone (puzzles travel in
// share links). They run in QuickJS (see ruleEngine.ts), which has no access
// to the page or any host API. In the browser, QuickJS itself runs in a Web
// Worker, one rule at a time; if a rule ever fails to finish, the worker is
// killed and replaced, so the app stays responsive whatever the rule does.

import { runRule, SandboxResult } from './ruleEngine';

export type { SandboxResult };

// Extra time beyond the rule's own deadline before the worker is killed.
// QuickJS checks its deadline between instructions; this covers a single slow
// built-in call.
const HARD_KILL_GRACE_MS = 1500;

interface Job {
  id: number;
  code: string;
  slab: unknown;
  timeout: number;
  resolve: (r: SandboxResult) => void;
}

class RuleWorker {
  private worker: Worker | null = null;
  private queue: Job[] = [];
  private current: Job | null = null;
  private killTimer: ReturnType<typeof setTimeout> | null = null;
  // Jobs wait until the worker has loaded QuickJS (see sandboxWorker.ts).
  private ready = false;
  private nextId = 1;

  run(code: string, slab: unknown, timeout: number): Promise<SandboxResult> {
    return new Promise(resolve => {
      this.queue.push({ id: this.nextId++, code, slab, timeout, resolve });
      this.pump();
    });
  }

  private ensureWorker(): Worker {
    if (!this.worker) {
      const worker = new Worker(new URL('./sandboxWorker.ts', import.meta.url), { type: 'module' });
      worker.addEventListener('message', (event: MessageEvent) => {
        if (event.data?.ready) {
          this.ready = true;
          this.pump();
          return;
        }
        const { id, success, error, result } = event.data;
        if (this.current && this.current.id === id) {
          this.finish({ success, error, result });
        }
      });
      worker.addEventListener('error', () => {
        // Fail everything waiting rather than respawning a worker that may
        // fail the same way; the next run() starts a fresh one.
        this.reset();
        if (this.killTimer) clearTimeout(this.killTimer);
        this.killTimer = null;
        const jobs = [...(this.current ? [this.current] : []), ...this.queue];
        this.current = null;
        this.queue = [];
        for (const job of jobs) job.resolve({ success: false, error: 'Sandbox worker failed', result: null });
      });
      this.worker = worker;
    }
    return this.worker;
  }

  private pump(): void {
    this.ensureWorker();
    if (!this.ready || this.current || this.queue.length === 0) return;
    const job = this.queue.shift()!;
    this.current = job;
    this.killTimer = setTimeout(() => {
      this.reset();
      this.finish({ success: false, error: 'Execution timeout exceeded', result: null });
    }, job.timeout + HARD_KILL_GRACE_MS);
    this.worker!.postMessage({ id: job.id, code: job.code, slab: job.slab, timeout: job.timeout });
  }

  private finish(result: SandboxResult): void {
    if (this.killTimer) clearTimeout(this.killTimer);
    this.killTimer = null;
    const job = this.current;
    this.current = null;
    job?.resolve(result);
    this.pump();
  }

  private reset(): void {
    this.worker?.terminate();
    this.worker = null;
    this.ready = false;
  }
}

let ruleWorker: RuleWorker | null = null;

/**
 * Evaluate a rule against one slab. On success, `result` is the rule's return
 * value coerced to a boolean.
 */
export async function executeCodeSafely(
  code: string,
  slab: any,
  timeout: number = 1000
): Promise<SandboxResult> {
  if (typeof Worker === 'undefined') {
    // Node scripts and tests: run QuickJS directly.
    return runRule(code, slab, timeout);
  }
  if (!ruleWorker) ruleWorker = new RuleWorker();
  return ruleWorker.run(code, slab, timeout);
}
