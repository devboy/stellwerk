export { download } from '../../workbench/fileActions.ts';

/** A name every system can keep: what was typed, without signs that mean something in a path. */
export function fileName(title: string, detail: string, extension: string): string {
  const clean = title
    .normalize('NFC')
    .replace(/[\\/:*?"<>|\p{Cc}]+/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/^\.+/, '')
    .slice(0, 80)
    .trim();
  return `${clean || 'Patch'} ${detail.replace(':', 'x')}.${extension}`;
}
