import type { Project } from '../generated/contracts';

export function pushUndoSnapshot(past: Project[], previous: Project, limit: number): Project[] {
  return [...past.slice(-(limit - 1)), previous];
}

export function recordUndoApplied(
  past: Project[],
  future: Project[],
  current: Project,
): { past: Project[]; future: Project[] } {
  return { past: past.slice(0, -1), future: [...future, current] };
}

export function recordRedoApplied(
  past: Project[],
  future: Project[],
  current: Project,
): { past: Project[]; future: Project[] } {
  return { past: [...past, current], future: future.slice(0, -1) };
}
