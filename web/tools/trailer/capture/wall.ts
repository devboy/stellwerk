import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { BrowserContext } from 'playwright-core';

const PICTURE = /\/studio\/wall\/([^/?]+\.webp)/;

/**
 * Sees to it that only pictures the wall's list marks as ours hang in the room: others are not handed out, and one that
 * is asked for all the same stops the film. `make site` leaves them out already; this is the proof of it.
 */
export async function watchWall(context: BrowserContext, site: string) {
  const list = JSON.parse(readFileSync(join(site, 'studio/wall/list.json'), 'utf8')) as {
      file: string;
      ours?: boolean;
    }[],
    ours = new Set(list.filter(picture => picture.ours).map(({ file }) => file)),
    borrowed = new Set<string>();
  await context.route(PICTURE, route => {
    const [, file] = PICTURE.exec(route.request().url())!;
    if (ours.has(file!)) return route.continue();
    borrowed.add(file!);
    return route.abort();
  });
  return {
    check() {
      if (borrowed.size) throw new Error(`the room asked for pictures of others: ${[...borrowed].join(', ')}`);
    },
  };
}
