/** The Go rules as WebAssembly, as the worker loads them. */
import type { Gear } from '../../generated/contracts.ts';
import type { Core, CoreReply, Host } from './server.ts';
import type { Shelf } from './shelf.ts';

/** What the site ships, as the core asks for it: each answer is JSON. */
type Shipped = { index(): Promise<string>; modules(ids: string[]): Promise<string>; gear(): Promise<string> };
type Loaded = {
  open(begin: Uint8Array, shipped: Shipped): { error: string } | null;
  call(operation: string, params: string, blobs: Record<string, Uint8Array>, host: Host): Promise<CoreReply>;
};
type Go = { importObject: WebAssembly.Imports; run(instance: WebAssembly.Instance): Promise<void> };

export async function loadCore(
  base: string,
  get: (name: string) => Promise<Response>,
  shelf: Shelf,
  gear: () => Promise<Gear[]>,
): Promise<Core> {
  await import(/* @vite-ignore */ new URL('wasm_exec.js', base).href);
  const scope = globalThis as unknown as { Go: new () => Go; stellwerkCore: Loaded },
    go = new scope.Go();
  const [{ instance }, begin] = await Promise.all([
    WebAssembly.instantiateStreaming(get('core.wasm'), go.importObject),
    get('data/begin.json').then(async response => new Uint8Array(await response.arrayBuffer())),
  ]);
  void go.run(instance);
  const failed = scope.stellwerkCore.open(begin, {
    index: async () => JSON.stringify(await shelf.index()),
    modules: async ids => JSON.stringify(await shelf.modules(ids)),
    gear: async () => JSON.stringify(await gear()),
  });
  if (failed) throw new Error(failed.error);
  return scope.stellwerkCore;
}
