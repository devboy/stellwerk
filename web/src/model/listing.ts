/**
 * The modules there are to see in lists and searches. A rack holds only what it uses or its user has changed; the rest of
 * the public library is listed by an entry each, which stands here as a module without jacks and controls until the
 * full one is loaded.
 */
import type { Definition, Entry } from '../generated/contracts.ts';

/** The jack labels of the modules that are only listed. */
const listedJacks = new WeakMap<Definition, string>();

export const isListedOnly = (definition: Definition): boolean => listedJacks.has(definition);

/** The labels of a module's jacks, also of one that is only listed. */
export const jackWords = (definition: Definition): string =>
  listedJacks.get(definition) ?? definition.ports.map(({ label }) => label).join(' ');

export function listedModule({ jacks = '', faces, variant = '', ...entry }: Entry): Definition {
  const module: Definition = {
    ...entry,
    variant,
    ...(faces ? { variants: faces } : {}),
    ports: [],
    controls: [],
    sources: [],
  };
  listedJacks.set(module, jacks);
  return module;
}

const merged = new WeakMap<readonly Definition[], WeakMap<readonly Definition[], readonly Definition[]>>();

/** Every module there is: those the rack holds, as it holds them, and the others of the library. */
export function listedModules(held: readonly Definition[], library: readonly Definition[]): readonly Definition[] {
  let withHeld = merged.get(library);
  if (!withHeld) merged.set(library, (withHeld = new WeakMap()));
  let all = withHeld.get(held);
  if (!all) {
    const ids = new Set(held.map(({ id }) => id));
    withHeld.set(held, (all = [...held, ...library.filter(({ id }) => !ids.has(id))]));
  }
  return all;
}
