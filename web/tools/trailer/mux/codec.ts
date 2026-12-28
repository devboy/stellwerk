import { SAMPLE_RATE } from '../sound/signal.ts';

/**
 * H.264 that every browser plays. The room is dark and full of slow gradients: a low crf, more bits for dark places
 * (aq-mode 3) and a weaker deblocking filter keep the fine dither of the source, which is what stops them banding.
 * Every shot is encoded alike, so that they join without being encoded again.
 */
export const PICTURE_CODEC = [
  ...['-c:v', 'libx264', '-preset', 'slow', '-crf', '15', '-profile:v', 'high'],
  ...['-x264-params', 'aq-mode=3:deblock=-1,-1'],
];
export const SOUND_CODEC = ['-c:a', 'aac', '-b:a', '256k', '-ar', String(SAMPLE_RATE)];
