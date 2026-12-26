/**
 * The library as a site ships it (internal/site): an index, which every search reads, and the modules in files of a few
 * dozen, each asked for when one of its modules is wanted. A module keeps the form it came in first, so the page and the
 * core see the same one while the page is open.
 *
 * A host keeps only the latest publication. So a page open since before may find a module moved, which the new index
 * then says, or written in a way it cannot read, which the index says by its format.
 */
import type { Definition, Entry } from '../../generated/contracts.ts';

type Index = { format: string; size: number; files: string[]; modules: Entry[] };
type File = { format: string; modules: Definition[] };
type Listing = { index: Index; places: Map<string, number> };

export const UNREACHED = 'The module could not be loaded. Check the connection and try again.';
export const OUTDATED = 'Stellwerk has been updated. Reload the page to get this module.';

export type Shelf = {
  index(): Promise<Entry[]>;
  /** Those of these modules that can be had. `problem` says why one that the library lists is missing. */
  modules(ids: readonly string[]): Promise<{ modules: Definition[]; problem?: string }>;
};

/** `read` gives a file of the site's library, or null if the site has none of this name. */
export function createShelf(read: <Content>(name: string, fresh: boolean) => Promise<Content | null>): Shelf {
  const known = new Map<string, Definition>(),
    /** Ids the list has not got, such as those of the user's own modules, so that it is not read anew for them. */
    unlisted = new Set<string>(),
    files = new Map<string, Promise<void>>();
  let listing: Listing | null = null,
    reading: Promise<Listing> | null = null,
    /** A publication that writes modules in another way is out: nothing more is taken over from the site. */
    outdated = false;

  const readIndex = async (): Promise<Listing> => {
    const index = await read<Index>('index.json', true);
    if (!index) throw new Error('index.json is missing');
    if (listing && index.format !== listing.index.format) {
      outdated = true;
      return listing;
    }
    unlisted.clear();
    return (listing = { index, places: new Map(index.modules.map(({ id }, place) => [id, place])) });
  };
  /** Reads the index anew; the one there is stays until that has arrived. */
  const refresh = () => (reading ??= readIndex().finally(() => (reading = null)));
  const listed = () => (listing ? Promise.resolve(listing) : refresh());

  /** The file a module is listed in, taken over whole. One that could not be had is asked for again next time. */
  const fetchFile = ({ size, files: versions }: Index, place: number) => {
    const number = Math.floor(place / size),
      name = `${number}.json?v=${versions[number]}`;
    let file = files.get(name);
    if (!file) {
      file = read<File>(name, false).then(content => {
        if (!content) throw new Error(`${name} is missing`);
        if (content.format !== listing!.index.format) {
          outdated = true;
          return;
        }
        for (const module of content.modules) if (!known.has(module.id)) known.set(module.id, module);
      });
      file.catch(() => files.delete(name));
      files.set(name, file);
    }
    return file;
  };

  const fetchListed = ({ index, places }: Listing, ids: readonly string[]) =>
    Promise.allSettled(
      ids.flatMap(id => {
        const place = places.get(id);
        return place === undefined || known.has(id) ? [] : [fetchFile(index, place)];
      }),
    );

  return {
    async index() {
      return (await listed()).index.modules;
    },
    async modules(ids) {
      const lacks = () => ids.some(id => !known.has(id) && !unlisted.has(id));
      let list: Listing | null = null;
      try {
        list = await listed();
        if (!outdated) await fetchListed(list, ids);
        // Not where the list said, or not in it: a new publication may be out, with a new list.
        if (lacks() && !outdated) {
          list = await refresh();
          if (!outdated) {
            for (const id of ids) if (!list.places.has(id)) unlisted.add(id);
            await fetchListed(list, ids);
          }
        }
      } catch {
        // Offline: what the list there is names is missing for now; what it does not name is not in the library.
      }
      const missing = ids.some(id => !known.has(id) && (!list || list.places.has(id))) || (outdated && lacks());
      return {
        modules: ids.flatMap(id => known.get(id) ?? []),
        ...(missing ? { problem: outdated ? OUTDATED : UNREACHED } : {}),
      };
    },
  };
}
