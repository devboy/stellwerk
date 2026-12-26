import { useEffect, useRef, useState } from 'react';
import type { Case } from '../generated/contracts';
import {
  geometryDraftIsDirty,
  reconcileGeometryDraft,
  retainGeometryConflicts,
  type GeometryConflict,
} from './formDraft';

/** The case as it is being edited. What changes underneath meanwhile is merged in, and where both changed it is asked. */
export function useGeometryDraft(value: Case, onDirtyChange: (dirty: boolean) => void) {
  const [base, setBase] = useState<Case>(() => structuredClone(value));
  const [draft, setDraft] = useState<Case>(() => structuredClone(value));
  const [conflicts, setConflicts] = useState<GeometryConflict[]>([]);
  const [message, setMessage] = useState('');
  const current = useRef({ base, draft });
  current.current = { base, draft };
  useEffect(() => {
    const { base: previousBase, draft: previousDraft } = current.current;
    const latestBase = structuredClone(value);
    if (!geometryDraftIsDirty(previousBase, previousDraft)) {
      setBase(latestBase);
      setDraft(latestBase);
      setConflicts([]);
    } else {
      const merged = reconcileGeometryDraft(previousBase, previousDraft, value);
      setBase(latestBase);
      setDraft({ ...value, ...merged.draft, placements: value.placements });
      setConflicts(retainGeometryConflicts(conflicts, merged.conflicts));
    }
    setMessage('');
  }, [value]);
  const dirty = geometryDraftIsDirty(base, draft);
  useEffect(() => {
    onDirtyChange(dirty);
  }, [dirty, onDirtyChange]);
  return {
    draft,
    setDraft,
    conflicts,
    message,
    setMessage,
    dirty,
    keepMine() {
      setBase(structuredClone(value));
      setConflicts([]);
      setMessage('Yours are kept. Look them over, then save.');
    },
    discardMine() {
      setBase(structuredClone(value));
      setDraft(structuredClone(value));
      setConflicts([]);
      setMessage('');
    },
  };
}
export type GeometryDraft = ReturnType<typeof useGeometryDraft>;
