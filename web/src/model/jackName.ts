import type { Definition } from '../generated/contracts.ts';

/** Without what stands in brackets at the end: it explains the module data to its owner and is not on the panel. */
export const withoutRemark = (name: string): string => name.replace(/\s*\([^()]*\)$/, '');

/** A jack's name as others should read it. */
export const jackName = (definition: Definition | undefined, portId: string): string =>
  withoutRemark(definition?.ports.find(({ id }) => id === portId)?.label ?? '');

/** "Monitor input L" and "Monitor input R" differ only in their last word, which is all there is room for. */
export function distinctLabels(labels: readonly string[]) {
  const words = labels.map(label => label.split(' '));
  let shared = 0;
  while (labels.length > 1 && words.every(own => own.length > shared + 1 && own[shared] === words[0][shared])) shared++;
  return words.map(own => own.slice(shared).join(' '));
}
