import { useAgent } from '../agent/useAgent';
import { useCaseMode } from '../casing/useCaseMode';
import { useKeeping } from '../keeping/useKeeping';
import { usePlanning } from '../planning';
import { useShare } from '../share';
import { useSounds } from '../sound';
import { useTimeline } from '../spatial/time/useTimeline';
import { useSignalWorld } from '../spatial/useSignalWorld';
import type { Feature, Workbench } from './api.ts';

/** Everything that extends the workbench, in the order in which it may claim keys. These are hooks: keep the list fixed. */
export const FEATURES: readonly ((workbench: Workbench) => Feature)[] = [
  usePlanning,
  useCaseMode,
  useSignalWorld,
  useTimeline,
  useShare,
  useKeeping,
  useSounds,
  useAgent,
];
