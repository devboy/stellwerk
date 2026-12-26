/** What the hardware and the displays of a panel do to its face, painted into its picture once, so that it costs nothing to draw. */
export type PanelFinish = {
  /** Where something round stands on the panel, in millimetres from its top-left corner. */
  shades: readonly { x: number; y: number; radius: number }[];
  /** Displays, whose light spills a little onto the panel around them. */
  glows: readonly { x: number; y: number; width: number; height: number }[];
};

/** How far around a part its shade reaches, as a share of its radius, and how far it falls to the lower side, away from the light. */
const SHADE = { reach: 1.45, fall: 0.14, dark: 0.5 };
const GLOW = { blurMm: 7, strength: 0.5 };

type Context = OffscreenCanvasRenderingContext2D;

/** The average colour of a display, brightened as light is; dark glass stays black and gives off nothing. */
function lightOf(context: Context, x: number, y: number, width: number, height: number): string | null {
  const { data } = context.getImageData(x, y, Math.max(1, width), Math.max(1, height));
  const sum = [0, 0, 0];
  let weights = 0;
  for (let at = 0; at < data.length; at += 16) {
    // What is lit counts for far more than the dark around it.
    const weight = (Math.max(data[at]!, data[at + 1]!, data[at + 2]!) / 255) ** 3 + 0.02;
    for (let channel = 0; channel < 3; channel += 1) sum[channel]! += data[at + channel]! * weight;
    weights += weight;
  }
  const color = sum.map(value => value / weights),
    peak = Math.max(...color);
  return peak < 40
    ? null
    : `rgba(${color.map(value => Math.round((value * 255) / peak))}, ${GLOW.strength * (peak / 255) ** 1.5})`;
}

/** Paints onto a panel picture that is upright in the context; `flipped` if its rows come out bottom first. */
export function paintFinish(context: Context, { shades, glows }: PanelFinish, pxPerMm: number, flipped: boolean) {
  for (const glow of glows) {
    const [x, y, width, height] = [glow.x, glow.y, glow.width, glow.height].map(mm => Math.round(mm * pxPerMm)) as [
      number,
      number,
      number,
      number,
    ];
    const color = lightOf(context, x, flipped ? context.canvas.height - y - height : y, width, height);
    if (!color) continue;
    context.save();
    // Only the blurred light around the display, never over what it shows.
    const around = new Path2D();
    around.rect(0, 0, context.canvas.width, context.canvas.height);
    around.rect(x, y, width, height);
    context.clip(around, 'evenodd');
    context.shadowColor = color;
    context.shadowBlur = GLOW.blurMm * pxPerMm;
    context.fillRect(x, y, width, height);
    context.restore();
  }
  for (const { x, y, radius } of shades) {
    const at = [x * pxPerMm, (y + radius * SHADE.fall) * pxPerMm] as const,
      outer = radius * SHADE.reach * pxPerMm;
    const gradient = context.createRadialGradient(...at, radius * 0.8 * pxPerMm, ...at, outer);
    gradient.addColorStop(0, `rgba(0, 0, 0, ${SHADE.dark})`);
    gradient.addColorStop(0.4, `rgba(0, 0, 0, ${SHADE.dark * 0.38})`);
    gradient.addColorStop(1, 'rgba(0, 0, 0, 0)');
    context.fillStyle = gradient;
    context.beginPath();
    context.arc(...at, outer, 0, Math.PI * 2);
    context.fill();
  }
}
