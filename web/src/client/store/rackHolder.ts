/**
 * Racks that are not in view, held once for everybody, to be looked at only: what stands in a rack that is open is for
 * its session to say. A rack is read when somebody wants it and again on news, and is let go of a while after nobody
 * does. It is held as it is stored, with what earlier versions saved as a setting not yet read as a position.
 */
import type { Backend, Project } from '../../generated/contracts.ts';
import { messageOf } from '../../loading/parts.ts';
import { RACK_ID } from '../../planning/model/workspace.ts';
import type { Held, Reading } from './held.ts';
import type { ListNews } from './rackList.ts';

export type RackOperations = Pick<Backend, 'loadRack'>;

/** Calls `run` once, a while from now, unless the returned function is called before. */
export type Later = (run: () => void) => () => void;

export type RackHolder = {
  /** One rack, read when somebody subscribes to it. What is held of it can be asked without. */
  rack(id: string): Reading<Project>;
  /** Those of these racks that have been read. */
  many(ids: readonly string[]): Reading<ReadonlyMap<string, Project>>;
  /** Reads a rack now, also if nobody else wants it, and gives what is held then. */
  refresh(id: string): Promise<Held<Project>>;
};

type Entry = {
  held: Held<Project>;
  readers: Set<() => void>;
  reading: Promise<Held<Project>> | null;
  /** Set when the read that is under way may be too old already. */
  again: boolean;
  keep(): void;
};

const UNREAD: Held<Project> = { value: null, revision: '', trouble: null };

export function createRackHolder(operations: RackOperations, news: ListNews, later: Later): RackHolder {
  const entries = new Map<string, Entry>();
  /** How many racks somebody reads; news is only listened to for them. */
  let wanted = 0,
    stopNews = () => {};

  const entryOf = (id: string): Entry => {
    let entry = entries.get(id);
    if (!entry) {
      entry = { held: UNREAD, readers: new Set(), reading: null, again: false, keep: () => {} };
      entries.set(id, entry);
    }
    return entry;
  };
  const hold = (entry: Entry, next: Held<Project>) => {
    const { value, revision, trouble } = entry.held;
    if (next.value === value && next.revision === revision && next.trouble === trouble) return;
    entry.held = next;
    entry.readers.forEach(run => run());
  };
  const read = (id: string, entry: Entry) =>
    (entry.reading ??= (async () => {
      do {
        entry.again = false;
        try {
          const { project, revision } = await operations.loadRack({ rack: id === RACK_ID ? undefined : id });
          const { held } = entry;
          const value = held.value && held.revision === revision ? held.value : project;
          hold(entry, { value, revision, trouble: null });
        } catch (cause) {
          hold(entry, { ...entry.held, trouble: messageOf(cause) });
        }
      } while (entry.again);
      entry.reading = null;
      return entry.held;
    })());
  const readAnew = (id: string, entry: Entry) => {
    entry.again = !!entry.reading;
    return read(id, entry);
  };
  const letGoLater = (id: string, entry: Entry) => {
    entry.keep();
    entry.keep = later(() => entries.delete(id));
  };
  const look = () => {
    for (const [id, entry] of entries) if (entry.readers.size) void readAnew(id, entry);
  };

  function subscribe(id: string, run: () => void) {
    const entry = entryOf(id);
    entry.keep();
    const first = !entry.readers.size;
    entry.readers.add(run);
    if (first) {
      if (!wanted++) stopNews = news(look);
      // A rack that could not be read the last time is simply unread again.
      if (!entry.held.value) hold(entry, UNREAD);
      void read(id, entry);
    }
    return () => {
      if (!entry.readers.delete(run) || entry.readers.size) return;
      if (!--wanted) stopNews();
      letGoLater(id, entry);
    };
  }
  const heldOf = (id: string) => entries.get(id)?.held ?? UNREAD;

  return {
    rack: id => ({ held: () => heldOf(id), subscribe: run => subscribe(id, run) }),
    many(ids) {
      let parts: readonly Held<Project>[] = [],
        all: Held<ReadonlyMap<string, Project>> | null = null;
      return {
        held() {
          const now = ids.map(heldOf);
          if (all && now.every((held, index) => held === parts[index])) return all;
          parts = now;
          all = {
            value: new Map(ids.flatMap((id, at) => (now[at]!.value ? [[id, now[at]!.value] as const] : []))),
            revision: now.map(held => held.revision).join(),
            trouble: now.find(held => held.trouble)?.trouble ?? null,
          };
          return all;
        },
        subscribe(run) {
          const stops = ids.map(id => subscribe(id, run));
          return () => stops.forEach(stop => stop());
        },
      };
    },
    async refresh(id) {
      const entry = entryOf(id);
      entry.keep();
      const held = await readAnew(id, entry);
      if (!entry.readers.size) letGoLater(id, entry);
      return held;
    },
  };
}
