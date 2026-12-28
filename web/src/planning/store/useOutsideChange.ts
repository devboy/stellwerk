import { useEffect, useState } from 'react';
import type { RealRack } from '../../generated/contracts';
import { describeRebuilt } from '../model/describeRebuilt';
import { AS_LOCKED, loadVersionNow } from './planningClient';

/** What another program did to the locked real rack, in words, or null if nothing. */
export function useOutsideChange(real: RealRack | undefined): string | null {
  const [text, setText] = useState<string | null>(null),
    changed = !!real?.changedOutside,
    versionId = real?.versionId ?? '';
  useEffect(() => {
    setText(null);
    if (!changed) return;
    let current = true;
    Promise.all([loadVersionNow(AS_LOCKED), loadVersionNow(versionId)])
      .then(
        ([before, after]) => describeRebuilt(before, after),
        () => 'Its modules or its case are different',
      )
      .then(said => {
        if (current) setText(said);
      });
    return () => {
      current = false;
    };
  }, [changed, versionId, real?.lockedBuild]);
  return text;
}
