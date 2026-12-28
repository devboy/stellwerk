/** Racks and desks over a store in memory, as the tests of the open racks and of their undo use them. */
import { BackendError } from '../../backend/errors.ts';
import type { Desk, DeskOp, Project } from '../../generated/contracts.ts';
import { tagsOfDesk } from '../../model/desk/cableTags.ts';
import type { KeptHistory } from '../historyStore.ts';
import type { HeldRack, Histories, Racks } from '../session.ts';
import type { DeskHistory } from './deskDocument.ts';
import type { KeptDeletions, KeptJournal } from '../history/keptSteps.ts';
import { createRacks, type DeskKeeping } from './racks.ts';

export const project = (name: string): Project => ({
  version: 1,
  name,
  definitions: [],
  instances: [],
  case: { name: 'Case', banks: [], rows: [], placements: [], sourceNotes: [], geometryConfidence: 'unmeasured' },
  patch: { connections: [], paths: [] },
});

/** Desks as the core keeps them, for the few operations these tests need, and what is kept beside them. */
export function deskShelf(desks = new Map<string, Desk>(), records = new Map<string, unknown>()): DeskKeeping {
  const revision = (desk: Desk) => JSON.stringify(desk);
  return {
    store: {
      desksNow: async () => ({
        desks: [...desks.values()].map(desk => ({ desk: structuredClone(desk), revision: revision(desk) })),
        damaged: [],
      }),
      async changeDesk({ desk: id, base, ops }) {
        const before = desks.get(id) ?? { format: 1, id, things: [], cables: [] };
        if (base !== (desks.has(id) ? revision(before) : '')) throw new BackendError({ kind: 'conflict', error: 'no' });
        const next = structuredClone(before),
          back: DeskOp[] = [];
        const wear = (id: string, on: readonly string[]) => {
          for (const cable of next.cables)
            cable.tags = [...(cable.tags ?? []).filter(tag => tag !== id), ...(on.includes(cable.id) ? [id] : [])];
        };
        for (const { put, takeAway, connect, style, tag, dropTag } of ops) {
          if (put) {
            next.things.push(put.thing);
            back.unshift({ takeAway: { thing: put.thing.id } });
          } else if (takeAway) {
            const thing = next.things.find(item => item.id === takeAway.thing)!;
            next.things = next.things.filter(item => item !== thing);
            const plugged = next.cables.filter(({ from, to }) => [from.thing, to.thing].includes(thing.id));
            next.cables = next.cables.filter(cable => !plugged.includes(cable));
            back.unshift({ put: { thing } }, ...plugged.map(cable => ({ connect: { cable } })));
          } else if (connect) {
            next.cables.push(connect.cable);
            back.unshift({ disconnect: { cable: connect.cable.id } });
          } else if (style) {
            const cable = next.cables.find(item => item.id === style.cable)!;
            back.unshift({ style: { cable: cable.id, color: cable.color } });
            cable.color = style.color;
          } else if (tag) {
            const { connectionIds, ...said } = tag.tag,
              was = tagsOfDesk(next).find(({ id }) => id === said.id);
            back.unshift(was ? { tag: { tag: was } } : { dropTag: { tag: said.id } });
            next.tags = [...(next.tags ?? []).filter(({ id }) => id !== said.id), said];
            wear(said.id, connectionIds);
          } else if (dropTag) {
            back.unshift({ tag: { tag: tagsOfDesk(next).find(({ id }) => id === dropTag.tag)! } });
            wear(dropTag.tag, []);
            next.tags = next.tags!.filter(({ id }) => id !== dropTag.tag);
          }
        }
        // As the core does: a desk left with a rack by itself is not kept, and is made anew by what takes that back.
        if (next.things.every(thing => thing.rack) && next.things.length < 2) {
          desks.delete(id);
          const anew = before.things.map(thing => ({ put: { thing } }));
          return { desk: { ...next, things: [] }, revision: '', back: anew };
        }
        desks.set(id, next);
        return { desk: structuredClone(next), revision: revision(next), back };
      },
    },
    deletedRacks: async () => new Set((records.get('deleted') as string[] | undefined) ?? []),
    setDeleted: async (racks, deleted) => {
      const now = new Set((records.get('deleted') as string[] | undefined) ?? []);
      for (const rack of racks) deleted ? now.add(rack) : now.delete(rack);
      records.set('deleted', [...now]);
    },
    histories: {
      read: async id => (records.get(id) as DeskHistory | undefined) ?? null,
      keep: async (id, history) => void records.set(id, structuredClone(history)),
    },
    steps: {
      journals: {
        read: async () =>
          new Map(
            [...records].flatMap(([key, record]) =>
              key.startsWith('journal ') ? [[key.slice('journal '.length), record as KeptJournal]] : [],
            ),
          ),
        keep: async (id, journal) => void records.set(`journal ${id}`, structuredClone(journal)),
      },
      deletions: {
        read: async () => (records.get('deletions') as KeptDeletions | undefined) ?? null,
        keep: async deletions => void records.set('deletions', structuredClone(deletions)),
      },
    },
  };
}

/** Several racks as a store keeps them, and their histories. */
export function open(
  desks = deskShelf(),
  stored = new Map<string, { project: Project; revision: number }>(),
  kept = new Map<string | undefined, KeptHistory>(),
) {
  let loads = 0,
    offline = false;
  const lost = new Set<string>(),
    stalled = new Map<string, Promise<void>>(),
    /** How a save of the project of this name is answered. */
    faults = new Map<string, BackendError['kind']>();
  const at = (rack: string | undefined) => {
    const id = rack ?? 'rack';
    if (!stored.has(id)) stored.set(id, { project: project(`${id} 0`), revision: 0 });
    return stored.get(id)!;
  };
  const answer = (rack: string | undefined): HeldRack => ({
    project: structuredClone(at(rack).project),
    warnings: [],
    // As with the core it is that of the content, so that what is taken back has the one from before again.
    revision: at(rack).project.name,
  });
  const store: Racks = {
    async loadRack({ rack }) {
      await stalled.get(rack ?? 'rack');
      if (offline) throw new TypeError('offline');
      if (lost.has(rack ?? 'rack')) throw new BackendError({ kind: 'missing', error: 'It is gone.' });
      loads++;
      return answer(rack);
    },
    async saveRack({ rack, revision, project }) {
      if (revision !== answer(rack).revision) throw new BackendError({ kind: 'conflict', error: 'It has changed.' });
      const fault = faults.get(project.name);
      if (fault) throw new BackendError({ kind: fault, error: 'Not like that.' });
      stored.set(rack ?? 'rack', { project: structuredClone(project), revision: at(rack).revision + 1 });
      return answer(rack);
    },
    importModules: async () => answer(undefined),
    restatePassport: async () => {},
  };
  const histories: Histories = {
    read: async rack => structuredClone(kept.get(rack) ?? null),
    keep: async (rack, history) => {
      kept.set(rack, structuredClone(history));
    },
  };
  const racks = createRacks(store, histories, desks);
  return {
    racks,
    store,
    histories,
    faults,
    loads: () => loads,
    cutOff: () => (offline = true),
    lose: (rack: string) => lost.add(rack),
    /** Holds back reading this rack until the function it gives is called. */
    stall(rack: string) {
      let resolve = () => {};
      stalled.set(rack, new Promise<void>(done => (resolve = done)));
      return resolve;
    },
    name: (rack: string) => at(rack).project.name,
    rename: (name: string) => () => project(name),
    take: (id: string) => racks.take(id === 'rack' ? null : { rack: id }),
    shown: () => racks.state().snapshot!.project.name,
  };
}
