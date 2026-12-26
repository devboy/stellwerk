import { useEffect, useRef, useState } from 'react';
import type { Definition } from '../generated/contracts';
import {
  equalCatalogDraft,
  mergeCatalogDraft,
  retainCatalogConflicts,
  toCatalogDraft,
  type CatalogDraft,
  type DraftConflict,
} from './draftMerge';

/** The module as it is being edited. What changes underneath meanwhile is merged in, and where both changed it is asked. */
export function useCatalogDraft(definition: Definition) {
  const [draft, setDraft] = useState<CatalogDraft>(() => toCatalogDraft(definition));
  const base = useRef(toCatalogDraft(definition));
  const [conflicts, setConflicts] = useState<DraftConflict[]>([]);
  const [reviewed, setReviewed] = useState(false);
  useEffect(() => {
    const incoming = toCatalogDraft(definition);
    if (equalCatalogDraft(base.current, incoming)) return;
    const result = mergeCatalogDraft(base.current, draft, incoming);
    base.current = incoming;
    setDraft(result.draft);
    const retained = retainCatalogConflicts(conflicts, result.conflicts);
    setConflicts(retained.conflicts);
    if (retained.changed) setReviewed(false);
  }, [definition]);
  return {
    draft,
    setDraft,
    conflicts,
    reviewed,
    /** The draft as the module has it saved. */
    saved: base.current,
    dirty: !equalCatalogDraft(base.current, draft),
    keepMine: () => setReviewed(true),
    takeIncoming: () => {
      const incoming = toCatalogDraft(definition);
      setDraft(incoming);
      base.current = incoming;
      setConflicts([]);
      setReviewed(false);
    },
  };
}
