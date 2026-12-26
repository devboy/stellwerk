import { counted } from '../model/counted.ts';

/** What hangs on jacks or controls that would go, in a few words. Takes what `removalImpact` lists. */
export function inUse(affected: readonly string[]): string {
  const number = (start: string) => affected.filter(item => item.startsWith(start)).length;
  const cables = number('cable '),
    settings = number('instance '),
    shared = number('control ');
  return [
    cables && counted(cables, 'cable'),
    settings && counted(settings, 'kept setting'),
    shared && counted(shared, 'control') + ' sharing its spot',
  ]
    .filter(Boolean)
    .join(', ');
}
