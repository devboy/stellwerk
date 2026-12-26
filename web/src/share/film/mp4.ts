/**
 * Writes one H.264 track into an MP4 file with its index at the front, so that it starts playing while it still loads.
 * It has no edit list, which Instagram does not take.
 * Boxes are described in ISO/IEC 14496-12 and 14496-15.
 */
export type EncodedFrame = {
  data: Uint8Array;
  key: boolean;
  /** In frames, as shown; encoders may hand frames over in another order. */ shownAt: number;
};
export type Track = {
  width: number;
  height: number;
  framesPerSecond: number;
  /** The decoder's configuration record, as the encoder gives it. */ avcConfig: Uint8Array;
  frames: readonly EncodedFrame[];
};

const encoder = new TextEncoder();
type Part = Uint8Array | number[];

const join = (parts: readonly Part[]) => {
  const all = new Uint8Array(parts.reduce((sum, part) => sum + part.length, 0));
  let at = 0;
  for (const part of parts) {
    all.set(part, at);
    at += part.length;
  }
  return all;
};
const u16 = (value: number) => [(value >>> 8) & 255, value & 255];
const u32 = (value: number) => [(value >>> 24) & 255, (value >>> 16) & 255, (value >>> 8) & 255, value & 255];
const zeros = (count: number) => new Uint8Array(count);
const box = (type: string, ...parts: Part[]) => {
  const content = join(parts);
  return join([u32(content.length + 8), encoder.encode(type), content]);
};
const full = (type: string, version: number, flags: number, ...parts: Part[]) =>
  box(type, [version, (flags >>> 16) & 255, (flags >>> 8) & 255, flags & 255], ...parts);
/** Leaves out the transform's rotation: a picture is shown as it is. */
const UPRIGHT = [0x10000, 0, 0, 0, 0x10000, 0, 0, 0, 0x40000000].flatMap(u32);

const TICKS = 256;

/** Neighbouring equal values as [how many, value]. */
function runs(values: readonly number[]): [number, number][] {
  const result: [number, number][] = [];
  for (const value of values) {
    const last = result.at(-1);
    if (last && last[1] === value) last[0] += 1;
    else result.push([1, value]);
  }
  return result;
}

function sampleTable(
  { width, height, avcConfig, frames }: Track,
  delays: readonly number[],
  firstByte: number,
): Uint8Array {
  const keys = frames.flatMap(({ key }, index) => (key ? [index + 1] : [])),
    reordered = delays.some(delay => delay !== 0);
  const picture = box(
    'avc1',
    zeros(6),
    u16(1),
    zeros(16),
    u16(width),
    u16(height),
    u32(0x480000),
    u32(0x480000),
    u32(0),
    u16(1),
    zeros(32),
    u16(24),
    u16(0xffff),
    box('avcC', avcConfig),
    box('colr', encoder.encode('nclx'), u16(1), u16(1), u16(1), [0]),
    box('pasp', u32(1), u32(1)),
  );
  return box(
    'stbl',
    full('stsd', 0, 0, u32(1), picture),
    full('stts', 0, 0, u32(1), u32(frames.length), u32(TICKS)),
    ...(reordered
      ? [
          full(
            'ctts',
            1,
            0,
            u32(runs(delays).length),
            runs(delays).flatMap(([count, delay]) => [...u32(count), ...u32(delay * TICKS)]),
          ),
        ]
      : []),
    full('stss', 0, 0, u32(keys.length), keys.flatMap(u32)),
    full('stsc', 0, 0, u32(1), u32(1), u32(frames.length), u32(1)),
    full(
      'stsz',
      0,
      0,
      u32(0),
      u32(frames.length),
      frames.flatMap(({ data }) => u32(data.length)),
    ),
    full('stco', 0, 0, u32(1), u32(firstByte)),
  );
}

export function writeMp4(track: Track): Uint8Array<ArrayBuffer> {
  const { width, height, framesPerSecond, frames } = track,
    scale = framesPerSecond * TICKS,
    length = frames.length * TICKS;
  // Below zero for a frame that is shown before its turn in the file.
  const delays = frames.map(({ shownAt }, index) => shownAt - index);
  const start = box('ftyp', encoder.encode('isom'), u32(0x200), encoder.encode('isomiso2avc1mp41'));
  const index = (firstByte: number) =>
    box(
      'moov',
      full(
        'mvhd',
        0,
        0,
        u32(0),
        u32(0),
        u32(scale),
        u32(length),
        u32(0x10000),
        u16(0x100),
        zeros(10),
        UPRIGHT,
        zeros(24),
        u32(2),
      ),
      box(
        'trak',
        full(
          'tkhd',
          0,
          3,
          u32(0),
          u32(0),
          u32(1),
          u32(0),
          u32(length),
          zeros(8),
          u16(0),
          u16(0),
          u16(0),
          u16(0),
          UPRIGHT,
          u32(width * 65536),
          u32(height * 65536),
        ),
        box(
          'mdia',
          full('mdhd', 0, 0, u32(0), u32(0), u32(scale), u32(length), u16(0x55c4), u16(0)),
          full('hdlr', 0, 0, u32(0), encoder.encode('vide'), zeros(12), encoder.encode('Video\0')),
          box(
            'minf',
            full('vmhd', 0, 1, zeros(8)),
            box('dinf', full('dref', 0, 0, u32(1), full('url ', 0, 1))),
            sampleTable(track, delays, firstByte),
          ),
        ),
      ),
    );
  // The index has the same length wherever the pictures begin.
  const firstByte = start.length + index(0).length + 8,
    bytes = frames.reduce((sum, { data }) => sum + data.length, 0);
  return join([start, index(firstByte), u32(bytes + 8), encoder.encode('mdat'), ...frames.map(({ data }) => data)]);
}
