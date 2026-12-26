/** The Go rules as WebAssembly, as the worker loads them. */
import type { Core, CoreReply, Host } from './server.ts';

type Loaded = {
  open(library: Uint8Array, rack: Uint8Array): { error: string } | null;
  call(operation: string, params: string, blobs: Record<string, Uint8Array>, host: Host): Promise<CoreReply>;
};
type Go = { importObject: WebAssembly.Imports; run(instance: WebAssembly.Instance): Promise<void> };

export async function loadCore(base: string, get: (name: string) => Promise<Response>): Promise<Core> {
  await import(/* @vite-ignore */ new URL('wasm_exec.js', base).href);
  const scope = globalThis as unknown as { Go: new () => Go; stellwerkCore: Loaded },
    go = new scope.Go();
  const bytes = async (name: string) => new Uint8Array(await (await get(name)).arrayBuffer());
  const [{ instance }, library, rack] = await Promise.all([
    WebAssembly.instantiateStreaming(get('core.wasm'), go.importObject),
    bytes('data/library.json'),
    bytes('data/rack.json'),
  ]);
  void go.run(instance);
  const failed = scope.stellwerkCore.open(library, rack);
  if (failed) throw new Error(failed.error);
  return scope.stellwerkCore;
}
