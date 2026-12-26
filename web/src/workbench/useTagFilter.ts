import { useMemo, useState } from 'react';
import type { Narrowing } from './api.ts';
import type { Project } from '../generated/contracts';
import { cablesWithAll, toggleTag } from '../model/tags';

export type TagFilter = {
  /** The tags asked for. A cable is shown if it has all of them. */
  ids: readonly string[];
  narrowed: Narrowing | null;
  narrow(next: Narrowing | null): void;
  /** The cables shown, or null while all are. */
  cables: ReadonlySet<string> | null;
  toggle(tagId: string): void;
  /** Asks for this tag alone. */
  show(tagId: string): void;
  clear(): void;
};

const NONE: readonly string[] = [];

/** Which cables are looked at by their tags. It only looks, so it is not part of the project. */
export function useTagFilter(project: Project | undefined): TagFilter {
  // A deleted tag is asked for again once an undo brings it back.
  const [chosen, choose] = useState(NONE);
  const ids = useMemo(() => chosen.filter(id => project?.patch.paths.some(tag => tag.id === id)), [project, chosen]);
  const [narrowed, narrow] = useState<Narrowing | null>(null);
  const cables = useMemo(() => {
    const tagged = project ? cablesWithAll(project, ids) : null;
    if (!narrowed) return tagged;
    return tagged ? new Set([...tagged].filter(id => narrowed.cables.has(id))) : narrowed.cables;
  }, [project, ids, narrowed]);
  return {
    ids,
    narrowed,
    narrow,
    cables,
    toggle: id => {
      if (project) choose(toggleTag(project, ids, id));
    },
    show: id => choose([id]),
    clear: () => {
      choose(NONE);
      narrow(null);
    },
  };
}
