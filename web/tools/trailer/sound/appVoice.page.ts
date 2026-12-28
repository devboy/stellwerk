// Runs in the browser: the app's own voice, played into a context that renders as fast as it can.
import { createVoice } from '../../../src/sound/sounds.ts';
import type { AppSound } from './cues.ts';
import { seeded } from '../chance.ts';

const LEAD_SECONDS = 0.005;

export async function play(sound: AppSound, seed: string, sampleRate: number, seconds: number) {
  const context = new OfflineAudioContext(2, Math.round(sampleRate * seconds), sampleRate);
  createVoice(context, context.destination, seeded(seed))(sound, LEAD_SECONDS);
  const rendered = await context.startRendering();
  return [Array.from(rendered.getChannelData(0)), Array.from(rendered.getChannelData(1))] as const;
}
