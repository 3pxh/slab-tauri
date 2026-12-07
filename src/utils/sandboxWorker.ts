// Worker entry: runs rules in QuickJS off the main thread.
import { preloadQuickJS, runRule } from './ruleEngine';

const post = (message: unknown) => (self as unknown as Worker).postMessage(message);

self.addEventListener('message', async (event: MessageEvent) => {
  const { id, code, slab, timeout } = event.data;
  const result = await runRule(code, slab, timeout);
  post({ id, ...result });
});

// Tell the page once the engine is loaded, so time spent downloading and
// compiling it never counts against a rule's time limit.
preloadQuickJS().then(() => post({ ready: true }));

export {};
