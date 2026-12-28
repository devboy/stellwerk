// What is heard of what happens: the one sound each shot names as its hero, and nothing else.
import { placed, type FilmShot } from '../film/model.ts';
import type { TimelineEvent } from '../edit/timeline.ts';
import { monoSound } from '../mux/ffmpeg.ts';
import type { Cue } from './cues.ts';
import { lengthOf, SAMPLE_RATE, sampleOfFrame } from './signal.ts';

/** The kinds of event that make a sound of their own, the object's winning over the pointer's. */
const SOUNDING = ['take', 'plug', 'place', 'view'];
/** How long after a press is over the thing it set going may still be heard, and how close typed keys follow. */
const ACTION_FRAMES = 16;

/** A press that could be the event of a shot, and the frames on which it begins and takes effect. */
type Press = { shot: string; by: 'click' | 'key'; frame: number; done: number };

function pressesOf(events: readonly TimelineEvent[]): Press[] {
  return events.flatMap((event): Press[] => {
    const { shot, frame, kind } = event;
    if (kind === 'key') return [{ shot, by: 'key', frame, done: frame }];
    if (kind !== 'down') return [];
    const up = events.find(other => other.kind === 'up' && other.shot === shot && other.frame >= frame);
    return [{ shot, by: 'click', frame, done: up?.frame ?? frame }];
  });
}

/**
 * The frame the click that is a shot's event is let go on: nothing else sounds from it to a moment after it has taken
 * effect, be it over a cut; presses in quick succession are one action, of which only the last is heard; and what takes
 * effect on the shot's last frame is answered by the cut, which makes no sound.
 */
function tickOf(events: readonly TimelineEvent[], id: string, lastFrame: number) {
  const presses = pressesOf(events),
    sounds = events.filter(event => SOUNDING.includes(event.kind));
  return presses.find(
    ({ shot, by, frame, done }) =>
      shot === id &&
      by === 'click' &&
      done < lastFrame &&
      !presses.some(other => other.shot === id && other.frame > frame && other.frame - frame <= ACTION_FRAMES) &&
      !sounds.some(sound => sound.frame >= frame && sound.frame <= done + ACTION_FRAMES),
  )?.done;
}

/** The sound each shot with a hero keeps, on its frame, trimmed by the hero's gain. */
export function heroesOf(events: readonly TimelineEvent[], shots: readonly FilmShot[]): Cue[] {
  return placed(shots).flatMap(({ shot: { id, hero }, from, frames }) => {
    if (!hero) return [];
    const frame =
      hero.sound === 'tick'
        ? tickOf(events, id, from + frames - 1)
        : events.find(event => event.shot === id && event.kind === hero.sound)?.frame;
    if (frame === undefined) throw new Error(`'${id}' names a ${hero.sound} as its hero, and nothing in it makes one`);
    return [{ frame, sound: hero.sound, ...(hero.gain !== undefined && { gain: hero.gain }) }];
  });
}

/** How long before its hit a hero may begin and how long it may ring, and what still counts as silence outside that. */
const LEADS = lengthOf(0.1),
  RINGS = lengthOf(2),
  SILENCE = 0.001;

/** What of the effects track is not as the cues say: a cue that is not heard, or a sound where no cue is. */
export async function astray(cues: readonly Cue[], effects: string, fps: number) {
  const heard = await monoSound(effects, SAMPLE_RATE, 'anull'),
    frame = sampleOfFrame(1, fps),
    ringing = new Uint8Array(heard.length),
    faults: string[] = [];
  for (const cue of cues) {
    const due = sampleOfFrame(cue.frame, fps),
      starts = heard.subarray(Math.max(0, due - frame), due + 2 * frame);
    if (!starts.some(value => Math.abs(value) > SILENCE))
      faults.push(`the hero ${cue.sound} on frame ${cue.frame} is not heard`);
    ringing.fill(1, Math.max(0, due - LEADS), due + RINGS);
  }
  const stray = heard.findIndex((value, index) => !ringing[index] && Math.abs(value) > SILENCE);
  if (stray >= 0) faults.push(`the effects sound at ${(stray / SAMPLE_RATE).toFixed(2)} s, where no hero is`);
  return faults;
}
