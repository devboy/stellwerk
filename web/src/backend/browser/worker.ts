/** Runs the browser mode away from the page. */
import type { ContractError, ExampleList, Gear, OperationName } from '../../generated/contracts.ts';
import { BackendError } from '../errors.ts';
import { loadCore } from './core.ts';
import { createShelf } from './shelf.ts';
import { browserServer, type Core, type Kept } from './server.ts';
import { indexedStorage } from './storage.ts';
import { SITE_LOCK } from '../local/names.ts';

export type ToWorker =
  { base: string } | { warm: readonly string[] } | { id: number; operation: OperationName; request: object };
export type FromWorker = { id: number } & ({ answer: unknown } | { error: ContractError });

let base = '';
let core: Promise<Core> | null = null;

async function get(name: string) {
  // These keep their names from build to build, so a copy the browser still holds is checked before it is used.
  const response = await fetch(new URL(name, base), { cache: 'no-cache' });
  if (!response.ok)
    throw new BackendError({ kind: 'storage', error: `${name} could not be loaded. Reload to try again.` });
  return response;
}
const json = async <Content>(name: string) => (await (await get(name)).json()) as Content;

const shelf = createShelf(async <Content>(name: string, fresh: boolean) => {
  // The files of the library are asked for with their version, the list is checked each time. A save may wait for them,
  // so a network that only hangs counts as none.
  const response = await fetch(new URL(`data/library/${name}`, base), {
    signal: AbortSignal.timeout(8000),
    ...(fresh ? { cache: 'no-cache' } : {}),
  });
  if (response.status === 404) return null;
  if (!response.ok) throw new Error(`${name}: ${response.status}`);
  return (await response.json()) as Content;
});

let devices: Promise<Gear[]> | null = null;
/** The gear the site ships, asked for once a desk has some or someone wants some. */
const gear = () =>
  (devices ??= json<Gear[]>('data/gear.json').catch(cause => {
    devices = null;
    throw cause;
  }));

function started(): Promise<Core> {
  core ??= loadCore(base, get, shelf, gear).catch(cause => {
    // Asked again, it tries again.
    core = null;
    console.error(cause);
    throw new BackendError({
      kind: 'storage',
      error: 'The part that checks and saves could not run. Reload to try again.',
    });
  });
  return core;
}

const FRESH = { rack: 'data/state.json', planning: 'data/planning.json', desks: 'data/desks.json' };

/** An example is a file like those people save. */
async function exampleFile(name: string) {
  const response = await get(`data/examples/${encodeURIComponent(name)}.stellwerk`);
  return { name: `${name}.stellwerk`, mediaType: 'application/zip', content: await response.blob() };
}

let library: Promise<string> | null = null;
const serve = browserServer({
  storage: indexedStorage,
  core: started,
  site: {
    library: () =>
      (library ??= json<{ library: string }>('data/site.json')
        .then(site => site.library)
        .catch(cause => {
          library = null;
          throw cause;
        })),
    fresh: key => json<Kept>(FRESH[key]),
  },
  exclusive: <Result>(work: () => Promise<Result>) => navigator.locks.request(SITE_LOCK, work) as Promise<Result>,
});

/** Reading what the site ships needs neither the core nor a turn: it changes nothing. */
function answer(operation: OperationName, request: object): Promise<unknown> {
  if (operation === 'loadLibrary') return shelf.index().then(modules => ({ modules }));
  if (operation === 'loadModules')
    return shelf.modules((request as { ids: string[] }).ids).then(({ modules, problem }) => {
      if (problem) throw new BackendError({ kind: 'storage', error: problem });
      return { modules };
    });
  if (operation === 'loadGear') return gear().then(gear => ({ gear }));
  if (operation === 'loadExamples') return json<ExampleList>('data/examples/index.json');
  if (operation === 'loadExample') return exampleFile((request as { name: string }).name);
  return serve(operation, request);
}

self.onmessage = async ({ data }: MessageEvent<ToWorker>) => {
  if ('base' in data) {
    base = data.base;
    return;
  }
  if ('warm' in data) {
    started().catch(() => undefined);
    // Saving compares with these, in the form the page has them now.
    shelf.modules(data.warm).catch(() => undefined);
    return;
  }
  const { id, operation, request } = data;
  try {
    self.postMessage({ id, answer: await answer(operation, request) } satisfies FromWorker);
  } catch (cause) {
    const { kind, message } = cause as BackendError;
    self.postMessage({ id, error: { kind, error: message } } satisfies FromWorker);
  }
};
