import type { Browser, Page } from 'playwright-core';
import { setTimeout as sleep } from 'node:timers/promises';
import { framesOf } from '../beats.ts';
import { FRAMES_PER_SECOND, type Format } from '../format.ts';
import { sendHand } from '../hand/send.ts';
import { planHand } from '../hand/timeline.ts';
import type { Shot } from '../shot.ts';
import { takeCamera } from './camera.ts';
import { takeChecks } from './checks.ts';
import type { Pictures } from './encode.ts';
import { screenshotGrab } from './grab.ts';
import { rehearse } from './rehearse.ts';
import type { SceneFile } from './scene.ts';
import { sceneOf } from './sceneFile.ts';
import { loadAlong, openShot, saved } from './setup.ts';

/** How far apart the frames are whose pose is visited before the shot, so that its prints have come. */
const LOAD_EVERY = 40;
/**
 * The app's own work on a key, as an undo reading its history, runs in real time while its clock stands, and nothing it
 * tells a test says when that is done.
 */
const KEY_WORK_MS = 1500;

type Recording = {
  /** How the app is drawn, and the pixels the scene file speaks of. */
  format: Format;
  pictures: Pictures;
  /** Where the pictures of each of the shot's plates go. */
  plates: Readonly<Record<string, Pictures>>;
  /** Filled with the shot's own tracks as it is filmed. */
  extra?: Record<string, unknown[]>;
  /** Pictures taken per frame, at even parts of its time, for the writer to make one of. */
  samples: number;
  /** The built app that is filmed. */
  site: string;
};

/** Plays a shot frame by frame, writes its pictures and returns its scene. */
export async function record(browser: Browser, shot: Shot, take: Recording): Promise<SceneFile> {
  const stretches = [{ at: 0, desk: shot.desk }, ...(shot.steps ?? [])];
  let scene: SceneFile | null = null;
  const writers = [take.pictures, ...Object.values(take.plates)];
  try {
    for (const [index, { at, desk }] of stretches.entries()) {
      const until = stretches[index + 1]?.at ?? shot.frames;
      scene = await play(browser, shot, { ...take, desk, from: at, until });
    }
    await Promise.all(writers.map(pictures => pictures.close()));
  } catch (error) {
    // Encoders left waiting for pictures would keep the process alive.
    for (const writer of writers) writer.abort();
    throw error;
  }
  return take.extra ? { ...scene!, extra: take.extra } : scene!;
}

type Stretch = { desk: Shot['desk']; from: number; until: number };

/** The shot on one desk from its start, pictured from the frame `from` to before `until`. */
async function play(
  browser: Browser,
  shot: Shot,
  { format, pictures, plates, extra, samples, site, desk, from, until }: Recording & Stretch,
) {
  const { stage, poseOf } = await openShot(browser, shot, format, desk, site),
    checks = takeChecks(stage, shot);
  let scene: SceneFile;
  try {
    const { page, clock } = stage,
      length = shot.frames;
    await loadAlong(
      stage,
      Array.from({ length: Math.ceil(length / LOAD_EVERY) + 1 }, (_, i) =>
        poseOf(Math.min(length - 1, i * LOAD_EVERY)),
      ),
    );
    const places = shot.gestures.flatMap(gesture => [
        ...('to' in gesture ? [gesture.to] : []),
        ...(gesture.does === 'click' && gesture.lands ? [gesture.lands.on] : []),
      ]),
      // A camera whose first key lies before the shot has a way there too; any other holds its first key until then.
      lead = Math.min(0, framesOf(shot.camera?.[0]?.at ?? 0)),
      aim = await rehearse(page, places, lead, length, poseOf),
      { width, height } = page.viewportSize()!,
      hand = planHand(shot.gestures, { aim, bounds: { width, height }, seed: shot.seed ?? shot.name }),
      grab = await screenshotGrab(page),
      place = async (frame: number) => {
        const pose = poseOf(frame);
        if (pose) await takeCamera(page, pose);
      };
    await place(lead);
    await clock.step(0);

    // At least one frame is played unfilmed: a picture taken before any time has passed is of the rehearsal's last pose.
    const first = -Math.max(1, shot.lead ?? 0);
    for (let frame = first; frame < until; frame += 1) {
      const pictured = frame >= from;
      for (let sample = 1; sample <= samples; sample += 1) {
        const time = Math.max(first, frame - 1 + sample / samples);
        await place(Math.max(lead, frame - (frame - time) * (shot.shutter ?? 1)));
        // What a button starts is taken up a step later. The press goes in as late in its frame as the steps allow, so
        // that this falls on the same frame however finely time is cut.
        const due = time - (samples - 1) / samples;
        const pressed = hand.presses.filter(press => press.frame === due);
        await sendHand(page, hand, time, pressed);
        const keyed = pressed.some(press => press.does === 'key');
        if (keyed) await sleep(KEY_WORK_MS);
        if (frame > first) await clock.step(1000 / FRAMES_PER_SECOND / samples);
        await saved(page);
        // What the key's work laid out in real time may have cleared the canvas: another frame draws it again.
        if (keyed) await clock.step(0);
        if (pictured) await pictures.write(await grab());
      }
      if (pictured) await takeExtras(page, shot, grab, plates, extra);
      if (frame >= 0) await checks.look();
    }

    if (until === length) await checks.atEnd();
    scene = sceneOf(shot, format, hand);
  } finally {
    await stage.close();
  }
  checks.afterClose();
  return scene;
}

async function takeExtras(
  page: Page,
  { extras }: Shot,
  grab: () => Promise<Buffer>,
  plates: Recording['plates'],
  extra: Recording['extra'],
) {
  if (!extras) return;
  for (const [name, read] of Object.entries(extras.tracks ?? {})) (extra![name] ??= []).push(await read(page));
  for (const [name, draw] of Object.entries(extras.plates ?? {})) {
    await draw(page);
    await plates[name]!.write(await grab());
  }
  await extras.restore?.(page);
}
