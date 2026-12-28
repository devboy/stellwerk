import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Case, Definition, Project } from '../../../src/generated/contracts.ts';
import { newCase } from '../../../src/model/caseChange.ts';
import { CASES } from '../../../src/model/libraryCases.ts';

const LIBRARY = join(import.meta.dirname, '../../../../data/library');

/** `module.jack > module.jack`, from an output to an input. */
type CableLine = `${string}.${string} > ${string}.${string}`;

/** One colour for each meaning, the same on every rack and on the cables between them. */
export const TAG_COLOR = {
  clock: '#e7bb68',
  hits: '#fa82a2',
  drone: '#83bbff',
  sequence: '#75e1ba',
} as const;
export type Tag = keyof typeof TAG_COLOR;
/** A cable that serves more than one voice belongs to none of their colours. */
const SHARED_COLOR = '#f2eee2';

/** Cables that are there for the same voices, which are their tags. */
type Run = { tags: readonly [Tag, ...Tag[]]; cables: readonly CableLine[] };

/** A rack in the words one would describe it with: what stands in each row from left to right, and what goes where. */
export type System = {
  name: string;
  body: NonNullable<Case['body']>;
  hp: number;
  /** Each module by the name the patch calls it and its entry in the library; a number leaves this many HP free. */
  rows: readonly (readonly (readonly [name: string, entry: string] | number)[])[];
  patch: readonly Run[];
};

/** How much of a system is there already: the cables that serve these tags, all without any. */
export type Built = {
  tags?: readonly Tag[];
  /** Cables that are in another colour than their tags give them. */
  colored?: Readonly<Partial<Record<CableLine, string>>>;
};

const definition = (entry: string) =>
  JSON.parse(readFileSync(join(LIBRARY, entry, 'module.json'), 'utf8')) as Definition;

function endsOf(line: CableLine) {
  const [from, to] = line.split(' > ').map(end => {
    const [instanceId, portId] = end.split('.');
    return { instanceId: instanceId!, portId: portId! };
  });
  return { from: from!, to: to! };
}

/** The rack as the app keeps one. A cable that doesn't lead from an output to an input is refused. */
export function rackOf({ name, body, hp, rows, patch }: System, { tags, colored }: Built = {}) {
  const kind = CASES.find(entry => entry.body === body)!,
    empty = newCase(kind, { hp, rows: rows.length }),
    known = new Map<string, Definition>(),
    placements: Case['placements'] = [];
  rows.forEach((row, index) => {
    let xHp = 0;
    for (const place of row) {
      if (typeof place === 'number') {
        xHp += place;
        continue;
      }
      const [instanceId, entry] = place,
        found = definition(entry);
      if (xHp + found.hp > hp) throw new Error(`${name}: ${entry} does not fit into row ${index + 1}`);
      known.set(instanceId, found);
      placements.push({ instanceId, rowId: empty.rows[index]!.id, xHp });
      xHp += found.hp;
    }
  });

  const port = ({ instanceId, portId }: { instanceId: string; portId: string }, direction: string) => {
    const found = known.get(instanceId)?.ports.find(({ id }) => id === portId);
    if (found?.direction !== direction)
      throw new Error(`${name}: ${instanceId}.${portId} is ${found ? `an ${found.direction}put` : 'not there'}`);
  };
  const drawn = patch
      .filter(run => !tags || run.tags.some(tag => tags.includes(tag)))
      .flatMap(run => run.cables.map(line => ({ line, tags: run.tags }))),
    connections = drawn.map(({ line, tags }, index) => {
      const { from, to } = endsOf(line);
      port(from, 'out');
      port(to, 'in');
      const color = colored?.[line] ?? (tags.length > 1 ? SHARED_COLOR : TAG_COLOR[tags[0]]);
      return { id: `cable-${index + 1}`, from, to, color };
    }),
    paths = [...new Set(drawn.flatMap(cable => cable.tags))].map(tag => ({
      id: `tag-${tag}`,
      label: tag,
      annotation: '',
      color: TAG_COLOR[tag],
      connectionIds: connections.filter((_, index) => drawn[index]!.tags.includes(tag)).map(({ id }) => id),
    }));
  const project = {
    version: 1,
    name,
    instances: [...known].map(([id, { id: definitionId }]) => ({ id, definitionId, status: 'owned', values: {} })),
    case: { ...empty, placements },
    patch: { connections, paths },
  } as unknown as Project;
  return { project, modules: [...new Map([...known.values()].map(found => [found.id, found])).values()] };
}
