/**
 * What answers the operations in the browser mode, as a server does in the other: it keeps other windows out, runs the
 * core over what the browser keeps, and commits what was written. The browser's parts are given to it, so that it can be
 * tried without them.
 */
import { PART_PREFIX, wires, type ContractError, type OperationName } from '../../generated/contracts.ts';
import { BackendError } from '../errors.ts';

/** An answer as it is kept and as the core gives it: its body, and the revision beside it. */
export type Kept = { body: unknown; revision?: string };
export type Written = { records: Record<string, string>; pictures: Record<string, Uint8Array<ArrayBuffer>> };
/** What the core reads while it runs. */
export type Host = {
  record(name: string): Promise<string | undefined>;
  names(): Promise<string[]>;
  picture(path: string): Promise<Uint8Array | undefined>;
};
export type CoreReply =
  | { error: string }
  | (Written & {
      value?: string;
      revision?: string;
      file?: { name: string; mediaType: string; content: Uint8Array<ArrayBuffer> };
    });
export type Core = {
  call(operation: string, params: string, blobs: Record<string, Uint8Array>, host: Host): Promise<CoreReply>;
};

/** What the browser keeps. `commit` takes over all of it or nothing. */
export type Storage = Host & {
  answer(key: string): Promise<(Kept & { library: string }) | undefined>;
  commit(write: Written & { forget: boolean; answers: Record<string, Kept & { library: string }> }): Promise<void>;
};

export type Site = {
  /** Names the shipped library; an answer kept with another one is worked out again. */
  library(): Promise<string>;
  /** The answer of someone who has saved nothing, worked out when the site was built. */
  fresh(key: AnswerKey | 'desks'): Promise<Kept>;
};

/** The reads that a first picture needs, and therefore must not wait for the core. */
export type AnswerKey = 'rack' | 'planning';

const keyOf = (operation: OperationName, request: { rack?: string }): AnswerKey | null =>
  operation === 'loadRack' && !request.rack ? 'rack' : operation === 'loadPlanning' ? 'planning' : null;

/** Which kept answer an operation's own answer is, if it is one. */
const answerFor = (operation: OperationName, request: { rack?: string }): AnswerKey | null =>
  keyOf(operation, request) ??
  (wires[operation].body === 'workspace'
    ? 'planning'
    : (operation === 'saveRack' || operation === 'importModules') && !request.rack
      ? 'rack'
      : null);

/** The answer of an operation in the shape of the contract. */
function answerOf(operation: OperationName, { body, revision }: Kept): unknown {
  const wire = wires[operation];
  if (wire.body) return { [wire.body]: body, revision };
  return wire.revision ? { ...(body as object), revision } : body;
}

export const FULL =
  'The storage of this browser is full, so this was not saved. Save everything to a file, then free some space.';
const UNREADABLE =
  'This browser could not read or save your rack. Private windows and a full disk are the usual reasons.';

const storageError = (cause: unknown) => {
  if (cause instanceof BackendError) return cause;
  console.error(cause);
  return new BackendError({
    kind: 'storage',
    error: (cause as { name?: string } | null)?.name === 'QuotaExceededError' ? FULL : UNREADABLE,
  });
};

/** A request as the core takes it: what is bytes goes apart. */
async function split(operation: OperationName, request: object) {
  const params: Record<string, unknown> = {},
    blobs: Record<string, Uint8Array> = {};
  const bytes = async (blob: Blob) => new Uint8Array(await blob.arrayBuffer());
  for (const [field, value] of Object.entries(request)) {
    if (value === undefined) continue;
    if (wires[operation].blobs.includes(field)) blobs[field] = await bytes(value as Blob);
    else if (wires[operation].fields[field] === 'parts')
      for (const part of value as { name: string; content: Blob }[])
        blobs[`${PART_PREFIX}${part.name}`] = await bytes(part.content);
    else params[field] = value;
  }
  return { params: JSON.stringify(params), blobs };
}

export function browserServer({
  storage,
  core,
  site,
  exclusive,
}: {
  storage: Storage;
  core: () => Promise<Core>;
  site: Site;
  /** Two windows of this site take turns, so that neither writes over what the other has just saved. */
  exclusive<Result>(work: () => Promise<Result>): Promise<Result>;
}) {
  const kept = async (key: AnswerKey): Promise<Kept | null> => {
    const [library, saved] = await Promise.all([site.library(), storage.answer(key)]);
    if (saved?.library === library) return saved;
    return (await storage.names()).length ? null : site.fresh(key);
  };

  const run = async (operation: OperationName, request: object): Promise<unknown> => {
    // Nobody waits for the core to be told that there is no desk. The first one is kept with the first change.
    if (operation === 'loadDesks') {
      const names = await storage.names();
      if (!names.length) return answerOf(operation, await site.fresh('desks'));
      if (!names.some(name => name.startsWith('desk/'))) return { desks: [], damaged: [] };
    }
    const key = keyOf(operation, request);
    const known = key && (await kept(key));
    if (known) return answerOf(operation, known);
    const { params, blobs } = await split(operation, request);
    const reply = await (await core()).call(operation, params, blobs, storage);
    if ('error' in reply) throw new BackendError(JSON.parse(reply.error) as ContractError);
    const value = reply.value === undefined ? undefined : { body: JSON.parse(reply.value), revision: reply.revision };
    const changes = !!wires[operation].changes,
      answered = answerFor(operation, request);
    if (changes || key || Object.keys(reply.records).length || Object.keys(reply.pictures).length) {
      await storage.commit({
        records: reply.records,
        pictures: reply.pictures,
        // The answers kept hold racks and their list, which no desk changes.
        forget: changes && operation !== 'changeDesk',
        answers: value && answered ? { [answered]: { ...value, library: await site.library() } } : {},
      });
    }
    if (reply.file)
      return {
        name: reply.file.name,
        mediaType: reply.file.mediaType,
        content: new Blob([reply.file.content], { type: reply.file.mediaType }),
      };
    return value && answerOf(operation, value);
  };

  return (operation: OperationName, request: object): Promise<unknown> =>
    exclusive(async () => {
      try {
        return await run(operation, request);
      } catch (cause) {
        throw storageError(cause);
      }
    });
}
