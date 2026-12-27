// The picture of the share page, however one came to the flat view: `make site` below /stellwerk/, on a computer with a
// graphics chip, as the room's light takes many minutes in software.
import assert from 'node:assert/strict';
import { join } from 'node:path';
import type { Page } from 'playwright-core';
import { likeness, samePicture, type Likeness } from '../src/rack3d/scenery/pictureLikeness.ts';
import { studio } from './app.ts';
import { ROOT, scenario } from './scenario.ts';
import { serveFolder } from './staticSite.ts';

/** The room is what is to be seen, so it is on, unlike elsewhere on a runner. */
const ROOM = { studioEnvironment: true };
/** What a computer that draws in software tells the app about itself, whatever this one is. */
const SLOW = `postMessage({ context: true, renderer: 'SwiftShader', drawMs: 0 });`;
/** Grey of 255: the top of a picture of the rack alone is black, a room's wall and floor are not. */
const BLACK = 8;

/** Opens the share page and returns its picture, coarse, once it has been taken. */
async function pagePicture(page: Page): Promise<Likeness> {
  await page.keyboard.press('u');
  const picture = page.locator('.link-card__picture[data-fresh] img');
  await picture.waitFor();
  const pixels = await picture.evaluate((image: HTMLImageElement) => {
    const canvas = Object.assign(document.createElement('canvas'), { width: 240, height: 126 }),
      to = canvas.getContext('2d')!;
    to.drawImage(image, 0, 0, canvas.width, canvas.height);
    return Array.from(to.getImageData(0, 0, canvas.width, canvas.height).data);
  });
  return likeness({ width: 240, height: 126, data: Uint8Array.from(pixels) });
}

/** The mean of the four cells in the upper corners, far from the rack. */
const corners = ({ cells }: Likeness) => (cells[0]! + cells[11]! + cells[12]! + cells[23]!) / 4;

scenario(
  'the share page shows the studio, also from the flat view',
  () => serveFolder(join(ROOT, 'build/site'), '/stellwerk/'),
  async (site, newProfile) => {
    const open = async (preferences: Record<string, unknown>) => {
      const profile = await newProfile({ ...ROOM, ...preferences });
      await profile.page.goto(site.url);
      return { ...profile, app: studio(profile.page) };
    };

    const stayed = await open({});
    await stayed.app.seeIn3D();
    const whole = await pagePicture(stayed.page);
    assert.ok(corners(whole) > BLACK, `the room is not in the picture taken in 3D: ${corners(whole)}`);
    await stayed.close();
    const shows = (picture: Likeness, way: string) =>
      assert.ok(samePicture(picture, whole), `${way}: not the picture taken in 3D, corners ${corners(picture)}`);

    const switched = await open({});
    await switched.app.seeIn3D();
    await switched.app.changeTo2D();
    shows(await pagePicture(switched.page), 'switched to 2D');
    await switched.page.keyboard.press('Escape');
    await switched.app.seeIn3D();
    await switched.close();

    const reloaded = await open({});
    await reloaded.app.seeIn3D();
    await reloaded.app.changeTo2D();
    await reloaded.app.seeAllLoaded();
    await reloaded.quiet();
    await reloaded.page.reload();
    await reloaded.app.see2D();
    shows(await pagePicture(reloaded.page), 'reloaded in 2D');
    await reloaded.close();

    // Not asked for yet, 3D stays shut on a computer too slow for it.
    const profile = await newProfile({ ...ROOM, slow3D: false });
    await profile.page
      .context()
      .route(/contextWorker.*\.js$/, route => route.fulfill({ contentType: 'text/javascript', body: SLOW }));
    await profile.page.goto(site.url);
    const slow = { ...profile, app: studio(profile.page) };
    await slow.app.see2D();
    shows(await pagePicture(slow.page), 'started in 2D on a slow computer');
    await slow.close();
  },
  'chip',
);
