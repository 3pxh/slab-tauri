// Runs a puzzle rule inside QuickJS compiled to WebAssembly.
//
// QuickJS is a separate JS engine: code inside it has no access to the page,
// network, storage, timers or any host API. Each run gets a deadline, a memory
// cap and a stack cap. This is the security boundary for rules; sandbox.ts
// additionally runs this off the main thread so the UI never stalls.

import type { QuickJSWASMModule } from 'quickjs-emscripten-core';

export interface SandboxResult {
  success: boolean;
  error: string | null;
  result: any;
}

const MEMORY_LIMIT_BYTES = 32 * 1024 * 1024;
// Kept well under the host engine's own native stack so QuickJS reports a
// stack overflow before the host does (recursion depth of a few hundred is fine).
const MAX_STACK_BYTES = 128 * 1024;

let modulePromise: Promise<QuickJSWASMModule> | null = null;

// Loaded lazily so the ~600KB engine is only fetched when a rule first runs.
function getQuickJS(): Promise<QuickJSWASMModule> {
  if (!modulePromise) {
    modulePromise = (async () => {
      const [{ newQuickJSWASMModuleFromVariant }, variant] = await Promise.all([
        import('quickjs-emscripten-core'),
        import('@jitl/quickjs-singlefile-browser-release-sync'),
      ]);
      return newQuickJSWASMModuleFromVariant(variant.default);
    })();
    modulePromise.catch(() => { modulePromise = null; });
  }
  return modulePromise;
}

/** Loads the engine ahead of time; resolves false if it can't be loaded. */
export function preloadQuickJS(): Promise<boolean> {
  return getQuickJS().then(() => true, () => false);
}

// If the host itself fails while running QuickJS (e.g. its native stack runs
// out), that WebAssembly instance may be left in a bad state. Drop it; the next
// run gets a fresh one.
function discardModule(): void {
  modulePromise = null;
}

// Run inside the sandbox before the rule. Removes the only non-deterministic
// built-ins QuickJS has, so a rule always gives the same answer.
const PRELUDE = `
  Math.random = function () { throw new Error('Math.random is not allowed in rules'); };
  Date = undefined;
`;

export async function runRule(code: string, slab: unknown, timeoutMs: number): Promise<SandboxResult> {
  let QuickJS: QuickJSWASMModule;
  try {
    QuickJS = await getQuickJS();
  } catch (error) {
    return { success: false, error: `Failed to load sandbox: ${String(error)}`, result: null };
  }

  let result: SandboxResult;
  const deadline = Date.now() + timeoutMs;
  try {
    const runtime = QuickJS.newRuntime();
    runtime.setMemoryLimit(MEMORY_LIMIT_BYTES);
    runtime.setMaxStackSize(MAX_STACK_BYTES);
    runtime.setInterruptHandler(() => Date.now() > deadline);
    const vm = runtime.newContext();
    try {
      // The rule and the slab go in as strings. The rule is compiled on its
      // own as a function body, and the
      // slab is parsed as JSON (so its data can never run as code).
      for (const [name, value] of [['__code', code], ['__slabJson', JSON.stringify(slab)]]) {
        const handle = vm.newString(value);
        vm.setProp(vm.global, name, handle);
        handle.dispose();
      }

      const source =
        `${PRELUDE}\n` +
        `(function () {\n` +
        `  const rule = new Function('slab', __code);\n` +
        `  const slab = JSON.parse(__slabJson);\n` +
        `  __code = undefined; __slabJson = undefined;\n` +
        `  return !!rule(slab);\n` +
        `})()`;

      const evaluated = vm.evalCode(source, 'rule.js');
      if (evaluated.error) {
        const err = vm.dump(evaluated.error);
        evaluated.error.dispose();
        const message = Date.now() > deadline
          ? 'Execution timeout exceeded'
          : (err && typeof err === 'object' && 'message' in err ? String(err.message) : String(err));
        result = { success: false, error: message, result: null };
      } else {
        const value = vm.dump(evaluated.value);
        evaluated.value.dispose();
        result = { success: true, error: null, result: value === true };
      }
    } finally {
      vm.dispose();
      runtime.dispose();
    }
  } catch (error) {
    discardModule();
    result = {
      success: false,
      error: `Rule crashed the sandbox: ${error instanceof Error ? error.message : String(error)}`,
      result: null,
    };
  }
  return result;
}
