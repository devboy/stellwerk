import { useEffect } from 'react';
import type { Feature, Workbench } from './api';
import { FEATURES } from './features';
import { useOpening } from './useOpening';
import type { useWorkbench } from './useWorkbench';

/** What extends the workbench, and what of it the workbench has to know: what is locked and which patch is plugged in. */
export function useFeatures(
  workbench: Workbench,
  view: Pick<ReturnType<typeof useWorkbench>, 'setLocked' | 'setPluggedIn'>,
): Feature[] {
  const features = FEATURES.map(useFeature => useFeature(workbench));
  const locked = features.find(feature => feature.locked)?.locked ?? null;
  useEffect(() => view.setLocked(locked), [locked]);
  const pluggedIn = features.find(feature => feature.patchName)?.patchName ?? null;
  useEffect(() => view.setPluggedIn(pluggedIn), [pluggedIn]);
  const opening = useOpening(workbench, features);
  return [...features, opening];
}
