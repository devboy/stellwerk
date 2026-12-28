// Paints a layer of white type onto a plane of a filmed scene. The type is lit by what the camera sees of that plane
// with nothing before it, and covered by what stands in front of it, both taken from the app's own drawing of the frame.
import { ffmpeg } from '../mux/ffmpeg.ts';

export type Paint = {
  /** The scene and, beside it, its plates `<scene>.white.mp4`, `.black.mp4` and `.behind.mp4`. */
  scene: string;
  /** The type as white on clear, one picture per frame of the scene. */
  type: string;
  out: string;
  /** How many times the light of the bare plane the paint gives back, while that is well under its brightest. */
  gain: number;
  /** The colour the paint comes to where it is brightest, of 255. */
  ink?: readonly [r: number, g: number, b: number];
};

/** The brightest white paint gets, of 255: it comes to it softly, so that no lit part of a letter turns flat. */
const BRIGHTEST = 244;
/** How much of the face's own grain shows in the paint; its light and its shadows' edges show in full. */
const GRAIN = 0.25;

const FULL = 'scale=in_color_matrix=bt709:in_range=tv:out_range=pc,format=gbrp';
/** Screen colours to light, so that what two backdrops leave of a pixel can be subtracted. */
const LIGHT = "lut='255*if(lte(val/255\\,0.04045)\\,val/255/12.92\\,pow((val/255+0.055)/1.055\\,2.4))'";

export async function paintType({ scene, type, out, gain, ink = [BRIGHTEST, BRIGHTEST, BRIGHTEST] }: Paint) {
  const plate = (name: string) => scene.replace(/\.mp4$/, `.${name}.mp4`);
  const [r, g, b] = ink.map(most => `${most * 257}*tanh(val*${gain / (most * 257)})`);
  await ffmpeg([
    ...[scene, plate('white'), plate('black'), plate('behind'), type].flatMap(file => ['-i', file]),
    '-filter_complex',
    [
      `[0:v]${FULL}[beauty]`,
      `[1:v]${FULL},${LIGHT},extractplanes=g[white]`,
      `[2:v]${FULL},${LIGHT},extractplanes=g[black]`,
      // What shows of the backdrop through the things in front: 1 where nothing stands, 0 where they cover all.
      '[white][black]blend=all_mode=subtract[open]',
      '[4:v]format=rgba,alphaextract,format=gray[letters]',
      '[letters][open]blend=all_mode=multiply,format=gbrp[mask]',
      // About half the face’s colour, the warmth of the lamp; in sixteen bits, or a dark wall lifted this far shows its steps.
      `[3:v]${FULL},hue=s=0.55,format=gbrp16le,split[face][rough]`,
      '[face]bilateral=sigmaS=9:sigmaR=0.06:planes=7[smooth]',
      `[rough][smooth]blend=all_mode=normal:all_opacity=${GRAIN},` +
        `lutrgb=r='${r}':g='${g}':b='${b}',format=gbrp[paint]`,
      '[beauty][paint][mask]maskedmerge,scale=out_color_matrix=bt709:out_range=tv,format=yuv420p,' +
        'setparams=color_primaries=bt709:color_trc=bt709:colorspace=bt709[painted]',
    ].join(';'),
    ...['-map', '[painted]', '-c:v', 'libx264', '-preset', 'medium', '-crf', '10'],
    ...['-color_primaries', 'bt709', '-color_trc', 'bt709', '-colorspace', 'bt709', '-movflags', '+faststart', out],
  ]);
}
