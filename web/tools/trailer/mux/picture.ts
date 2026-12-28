// A shot's picture: its scene, its title layer over it where that is not clear, in BT.709 as players expect of HD.
import type { Picture } from './ffmpeg.ts';

const MATRICES: Record<string, 'bt709' | 'bt601'> = { bt709: 'bt709', bt470bg: 'bt601', smpte170m: 'bt601' };

/** To BT.709 in the video range. A YUV picture has to say which matrix made it: a guess would shift its colours. */
const asBt709 = ({ path, pixelFormat, matrix = 'unknown', fullRange }: Picture) => {
  let from = '';
  if (!/^(rgb|bgr|gbr|argb|abgr|pal8)/.test(pixelFormat)) {
    const known = MATRICES[matrix];
    if (!known) throw new Error(`${path} is YUV with the colour matrix "${matrix}": the capture must tag it BT.709`);
    from = `:in_color_matrix=${known}:in_range=${fullRange ? 'full' : 'limited'}`;
  }
  return `scale=flags=accurate_rnd+full_chroma_int${from}:out_color_matrix=bt709:out_range=limited`;
};

/** What the film says about itself, so that no player has to guess its colours. */
const TAGGED = 'format=yuv420p,setparams=range=limited:color_primaries=bt709:color_trc=bt709:colorspace=bt709';

const prepared = (input: number, picture: Picture, format: string) =>
  `[${input}:v]setpts=PTS-STARTPTS,${asBt709(picture)},format=${format},setsar=1`;

/** The filters from the scene (input 0) and the title layer (input 1) to `[picture]`. */
export function pictureFilters(scene: Picture, layer?: Picture) {
  const below = prepared(0, scene, 'yuv420p'),
    done = `${TAGGED}[picture]`;
  if (!layer) return `${below},${done}`;
  return [
    `${below}[scene]`,
    `${prepared(1, layer, 'yuva420p')}[layer]`,
    `[scene][layer]overlay=format=yuv420:alpha=straight:eof_action=pass,${done}`,
  ].join(';');
}
