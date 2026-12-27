/** The quiet sounds of plugs and panels, made on the spot. Nothing is set up before the first one is wanted. */
export type Sound = 'take' | 'plug' | 'unplug' | 'lift' | 'place';

type Click = { at: number; frequency: number; sharpness: number; seconds: number; level: number };
type Body = { at: number; from: number; to: number; seconds: number; level: number };
const SOUNDS: Record<Sound, { clicks: readonly Click[]; bodies: readonly Body[] }> = {
  take: { clicks: [{ at: 0, frequency: 1500, sharpness: 0.8, seconds: 0.03, level: 0.1 }], bodies: [] },
  // The tip passes the spring, then the shoulder meets the nut.
  plug: {
    clicks: [
      { at: 0, frequency: 3100, sharpness: 3, seconds: 0.012, level: 0.3 },
      { at: 0.038, frequency: 1900, sharpness: 2, seconds: 0.02, level: 0.42 },
    ],
    bodies: [{ at: 0.038, from: 210, to: 130, seconds: 0.06, level: 0.3 }],
  },
  unplug: {
    clicks: [{ at: 0, frequency: 2300, sharpness: 2.5, seconds: 0.016, level: 0.3 }],
    bodies: [{ at: 0, from: 170, to: 260, seconds: 0.04, level: 0.16 }],
  },
  lift: {
    clicks: [{ at: 0, frequency: 900, sharpness: 0.7, seconds: 0.09, level: 0.09 }],
    bodies: [{ at: 0.01, from: 120, to: 175, seconds: 0.09, level: 0.14 }],
  },
  place: {
    clicks: [
      { at: 0, frequency: 1250, sharpness: 1.4, seconds: 0.025, level: 0.3 },
      { at: 0.055, frequency: 1700, sharpness: 1.6, seconds: 0.018, level: 0.16 },
    ],
    bodies: [{ at: 0, from: 150, to: 82, seconds: 0.12, level: 0.42 }],
  },
};
const LOUDNESS = 0.32,
  SILENT = 0.0001;

/** Plays the sounds into a context at a time of its own, live or while a film is mixed. */
export function createVoice(context: BaseAudioContext, into: AudioNode, chance: () => number = Math.random) {
  const out = context.createGain(),
    noise = context.createBuffer(1, context.sampleRate / 5, context.sampleRate),
    samples = noise.getChannelData(0);
  out.gain.value = LOUDNESS;
  out.connect(into);
  for (let index = 0; index < samples.length; index += 1) samples[index] = chance() * 2 - 1;
  /** A level that is there at once and dies away. */
  const dying = (begin: number, seconds: number, level: number) => {
    const gain = context.createGain();
    gain.gain.setValueAtTime(level, begin);
    gain.gain.exponentialRampToValueAtTime(SILENT, begin + seconds);
    gain.connect(out);
    return gain;
  };
  return (sound: Sound, now: number) => {
    // No two plugs sound quite the same.
    const tuning = 0.95 + chance() * 0.1;
    for (const { at, frequency, sharpness, seconds, level } of SOUNDS[sound].clicks) {
      const source = context.createBufferSource(),
        filter = context.createBiquadFilter();
      source.buffer = noise;
      filter.type = 'bandpass';
      filter.frequency.value = frequency * tuning;
      filter.Q.value = sharpness;
      source.connect(filter).connect(dying(now + at, seconds, level));
      source.start(now + at, chance() * 0.05, seconds);
    }
    for (const { at, from, to, seconds, level } of SOUNDS[sound].bodies) {
      const tone = context.createOscillator();
      tone.frequency.setValueAtTime(from * tuning, now + at);
      tone.frequency.exponentialRampToValueAtTime(to * tuning, now + at + seconds);
      tone.connect(dying(now + at, seconds, level));
      tone.start(now + at);
      tone.stop(now + at + seconds);
    }
  };
}

export function createSounds(): { play(sound: Sound): void; dispose(): void } {
  let audio: AudioContext | null = null,
    voice: ReturnType<typeof createVoice>;
  const start = () => {
    audio = new AudioContext();
    voice = createVoice(audio, audio.destination);
    return audio;
  };
  return {
    play(sound) {
      const context = audio ?? start();
      if (context.state === 'suspended') void context.resume();
      voice(sound, context.currentTime + 0.004);
    },
    dispose() {
      void audio?.close();
      audio = null;
    },
  };
}
