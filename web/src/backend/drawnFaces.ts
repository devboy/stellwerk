import type { Definition, PictureAddress } from '../generated/contracts.ts';
import { untilAnswered } from './retrying.ts';

/**
 * The faces the build drew from the library (tools/faceplates/build.mjs). Their index gives the version and panel colour
 * of each, by module or by module and faceplate; `base` is the path or address the app is served below.
 */
export function drawnFaces(base: string) {
  let index: Record<string, [version: string, tone: string]> = {};
  let loading: Promise<void> | undefined;
  const at = (key: string, [version, tone]: [string, string]): PictureAddress => {
    const stem = `${base}faces/${key.replaceAll('/', '--')}`,
      sizes = (kind: string) => ({
        full: `${stem}${kind}.webp?v=${version}`,
        display: `${stem}${kind}.display.webp?v=${version}`,
      });
    return { ...sizes(''), bare: sizes('.bare'), tone };
  };
  /** The index keeps its name from build to build, so the server is asked each time whether it changed. */
  const read = async (fetcher: typeof fetch) => {
    const response = await fetcher(`${base}faces/index.json`, { cache: 'no-cache' });
    // A server that is busy or broken is asked again; one that says no has none.
    if (response.status === 429 || response.status >= 500) throw new Error(`faces/index.json: ${response.status}`);
    return response.ok ? ((await response.json()) as typeof index) : {};
  };
  return {
    /** Settles once the index is here; a build without drawn faces has none. */
    ready: (fetcher: typeof fetch) =>
      (loading ??= untilAnswered(() => read(fetcher), { onTrouble: console.warn }).then(found => {
        index = found;
      })),
    of({ id, defaultVariant }: Definition): PictureAddress | undefined {
      const own = defaultVariant && `${id}/${defaultVariant}`,
        key = own && index[own] ? own : id,
        found = index[key];
      return found && at(key, found);
    },
  };
}
