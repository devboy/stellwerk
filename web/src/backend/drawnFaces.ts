import type { Definition, PictureAddress } from '../generated/contracts.ts';

/**
 * The faces the build drew from the library, for modules without a photograph. Their index names them by module, or by
 * module and faceplate; `base` is the path or address the app is served below.
 */
export function drawnFaces(base: string) {
  let index: Record<string, PictureAddress> = {};
  let loading: Promise<void> | undefined;
  const at = (address: PictureAddress): PictureAddress => ({
    full: `${base}faces/${address.full}`,
    display: `${base}faces/${address.display}`,
    ...(address.bare ? { bare: at(address.bare) } : {}),
  });
  return {
    /** Settles once the index is here; a build without drawn faces has none. */
    ready: (fetcher: typeof fetch) =>
      (loading ??= fetcher(`${base}faces/index.json`)
        .then(async response => {
          if (response.ok) index = (await response.json()) as typeof index;
        })
        .catch(error => {
          loading = undefined;
          console.warn(error);
        })),
    of({ id, defaultVariant }: Definition): PictureAddress | undefined {
      const found = defaultVariant ? (index[`${id}/${defaultVariant}`] ?? index[id]) : index[id];
      return found && at(found);
    },
  };
}
