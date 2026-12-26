/**
 * The library as a site ships it (internal/site): an index, which every search reads, and the modules in files of a few
 * dozen, each asked for when one of its modules is wanted. A module keeps the form it came in first, so that the page and
 * the core that saves agree about it while the page is open, even if a new version is published meanwhile.
 */
import type { Definition, Entry } from '../../generated/contracts.ts';

type Index = { size: number; files: string[]; modules: Entry[] };

/** `read` gives a file of the site's library, or null if the site has none of this name (any more). */
export type Shelf = {
  index(): Promise<Entry[]>;
  /** Those of these modules that the library has, in full. */
  modules(ids: readonly string[]): Promise<Definition[]>;
};

export function createShelf(read: <Content>(name: string, fresh: boolean) => Promise<Content | null>): Shelf {
  const known = new Map<string, Definition>(),
    /** Ids the library has not got, such as those of the user's own modules. */
    unknown = new Set<string>(),
    files = new Map<string, Promise<void>>();
  let listing: Promise<{ index: Index; places: Map<string, number> }> | null = null;

  const list = () =>
    (listing ??= read<Index>('index.json', true)
      .then(index => {
        if (!index) throw new Error('index.json is missing');
        return { index, places: new Map(index.modules.map(({ id }, place) => [id, place])) };
      })
      .catch(cause => {
        listing = null;
        throw cause;
      }));

  /** The file this module is listed in, taken over whole. */
  const fetchFile = ({ size, files: versions }: Index, place: number) => {
    const number = Math.floor(place / size),
      name = `${number}.json?v=${versions[number]}`;
    let file = files.get(name);
    if (!file) {
      file = read<Definition[]>(name, false).then(modules => {
        for (const module of modules ?? []) if (!known.has(module.id)) known.set(module.id, module);
      });
      file.catch(() => files.delete(name));
      files.set(name, file);
    }
    return file;
  };

  const fetchListed = async (ids: readonly string[]) => {
    const { index, places } = await list();
    await Promise.all(
      ids.flatMap(id => {
        const place = places.get(id);
        return place === undefined ? [] : [fetchFile(index, place)];
      }),
    );
  };

  return {
    async index() {
      return (await list()).index.modules;
    },
    async modules(ids) {
      const missing = () => ids.filter(id => !known.has(id) && !unknown.has(id));
      await fetchListed(missing());
      if (missing().length) {
        // Not where the list said, or not in it at all: a new version may be out, with a new list.
        listing = null;
        await fetchListed(missing());
        for (const id of missing()) unknown.add(id);
      }
      return ids.flatMap(id => known.get(id) ?? []);
    },
  };
}
