import type { Browser, Page } from 'playwright-core';
import { setTimeout as sleep } from 'node:timers/promises';
import type { FilmPose } from '../../../src/rack3d/view/filmCamera.ts';
import { poseAt, stopsOf, takeCamera } from './camera.ts';
import { beatAt } from '../beats.ts';
import { FRAMES_PER_SECOND, type Format } from '../format.ts';
import { deskFile, type DeskPlan } from '../rack/deskFile.ts';
import type { Shot } from '../shot.ts';
import { openStage, type Stage } from './stage.ts';
import { strip } from './bars.ts';
import { driverOf } from './driver.ts';

/** A save ends in its own time; the app's stands meanwhile, so that every take is the same. */
export async function saved(page: Page) {
  while (await page.evaluate(() => window.__stellwerkTest!.studio().saving)) await sleep(5);
}

/** The stage of one shot, set up the way the shot wants the app, with the stops of its camera. */
export async function openShot(browser: Browser, shot: Shot, format: Format, desk: DeskPlan, site: string) {
  const stage = await openStage(browser, site, format, {
    desk: deskFile(desk),
    settings: shot.settings,
  });
  await strip(stage.page, shot);
  await shot.setup?.(
    driverOf(stage.page, async ms => {
      for (let left = Math.ceil((ms * FRAMES_PER_SECOND) / 1000); left > 0; left -= 1) {
        await stage.clock.step(1000 / FRAMES_PER_SECOND);
        await saved(stage.page);
      }
    }),
  );
  // The camera looks up jacks where they are once the room stands.
  await stage.clock.step(0);
  const stops = shot.camera ? await stopsOf(stage.page, shot.camera) : null;
  return { stage, poseOf: (frame: number): FilmPose | null => stops && poseAt(stops, beatAt(frame)) };
}

/** Visits the way of the camera once while time stands, so that no print is still coming when it is filmed. */
export async function loadAlong(stage: Stage, poses: readonly (FilmPose | null)[]) {
  await stage.clock.set('still');
  for (const pose of poses) {
    if (pose) await takeCamera(stage.page, pose);
    await stage.loaded();
  }
  await stage.clock.set('held');
}
