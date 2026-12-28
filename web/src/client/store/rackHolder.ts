/**
 * Racks that are not in view, held once for everybody, to be looked at only: what stands in a rack that is open is for
 * its session to say. A rack is read when somebody wants it and again on news, and is let go of a while after nobody
 * does. It is held as it is stored, with what earlier versions saved as a setting not yet read as a position.
 */
import type { Backend, Project } from '../../generated/contracts.ts';
import { messageOf } from '../../loading/parts.ts';
import { RACK_ID } from '../../planning/model/workspace.ts';
import type { Held, News, Reading } from './held.ts';
import { createHolder, UNREAD, type Holder } from './holder.ts';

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

type Entry = Holder<Project> & {
  /** Whether somebody is subscribed to it. */
  watched: boolean;
  reading: Promise<Held<Project>> | null;
  /** Set when the read that is under way may be too old already. */
  again: boolean;
  keep(): void;
};

export function createRackHolder(operations: RackOperations, news: News, later: Later): RackHolder {
  const entries = new Map<string, Entry>();
  /** How many racks somebody reads; news is only listened to for them. */
  let wanted = 0,
    stopNews = () => {};

  const entryOf = (id: string): Entry => {
    let entry = entries.get(id);
    if (!entry) {
      const made: Entry = {
        ...createHolder<Project>(() => watch(id, made)),
        watched: false,
        reading: null,
        again: false,
        keep: () => {},
      };
      entries.set(id, (entry = made));
    }
    return entry;
  };
  const read = (id: string, entry: Entry) =>
    (entry.reading ??= (async () => {
      do {
        entry.again = false;
        try {
          const { project, revision } = await operations.loadRack({ rack: id === RACK_ID ? undefined : id });
          const before = entry.held();
          const value = before.value && before.revision === revision ? before.value : project;
          entry.hold({ value, revision, trouble: null });
        } catch (cause) {
          entry.hold({ ...entry.held(), trouble: messageOf(cause) });
        }
      } while (entry.again);
      entry.reading = null;
      return entry.held();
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
    for (const [id, entry] of entries) if (entry.watched) void readAnew(id, entry);
  };

  /** The first reader of a rack has come; what is returned is for when the last one is gone. */
  function watch(id: string, entry: Entry) {
    entry.keep();
    entry.watched = true;
    if (!wanted++) stopNews = news(look);
    // A rack that could not be read the last time is simply unread again.
    if (!entry.held().value) entry.hold(UNREAD);
    void read(id, entry);
    return () => {
      entry.watched = false;
      if (!--wanted) stopNews();
      letGoLater(id, entry);
    };
  }
  const subscribe = (id: string, run: () => void) => entryOf(id).subscribe(run);
  const heldOf = (id: string) => entries.get(id)?.held() ?? UNREAD;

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
      if (!entry.watched) letGoLater(id, entry);
      return held;
    },
  };
}
