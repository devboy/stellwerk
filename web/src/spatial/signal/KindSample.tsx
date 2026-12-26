import { useMemo, type CSSProperties } from 'react';
import { KINDS, lightOf, type SignalKind } from './signalKinds';

/** The sample is drawn this small against the cable, and this large across it, in pixels. */
const PX_PER_MM = 0.4,
  HEIGHT = 8,
  BODY = 4,
  PX_PER_MM_ACROSS = BODY / 3.5,
  FINE = 2;

/** One period of a kind's pattern as a picture that can be laid end to end: the same light in the same even cable. */
function picture(kind: SignalKind, color: string): string {
  const { periodMm, lineMm, around, shade } = KINDS[kind],
    canvas = document.createElement('canvas'),
    context = canvas.getContext('2d')!;
  canvas.width = Math.round(periodMm * PX_PER_MM * FINE);
  canvas.height = HEIGHT * FINE;
  context.scale(FINE, FINE);
  context.fillStyle = `#${lightOf(color).getHexString()}`;
  const line = Math.max(1, Math.min(BODY, 2 * lineMm * PX_PER_MM_ACROSS));
  for (let column = 0; column < canvas.width; column += 1) {
    const { light, sway } = shade(((column + 0.5) / canvas.width) * periodMm),
      x = column / FINE;
    context.globalAlpha = 0.18 + Math.min(0.82, light * 1.4 * around * around);
    context.fillRect(x, (HEIGHT - BODY) / 2, 1 / FINE, BODY);
    context.globalAlpha = Math.min(1, light * 2.4 * (1 - around * around));
    // Never leaves the cable, as in the scene.
    context.fillRect(x, (HEIGHT - line) / 2 + (sway * (BODY - line)) / 2, 1 / FINE, line);
  }
  return canvas.toDataURL();
}

/** A short piece of cable with a kind of signal on it, standing still unless it is told to move. */
export function KindSample({
  kind,
  color = '#fbfaf6',
  width = 34,
  moving = false,
}: {
  kind: SignalKind;
  color?: string;
  width?: number;
  moving?: boolean;
}) {
  const { periodMm, speedMm } = KINDS[kind],
    image = useMemo(() => picture(kind, color), [kind, color]),
    period = periodMm * PX_PER_MM;
  const strip = {
    width: width + period,
    backgroundImage: `url(${image})`,
    backgroundSize: `${period}px ${HEIGHT}px`,
    animationDuration: `${periodMm / speedMm}s`,
    '--period': `${period}px`,
  } as CSSProperties;
  return (
    <span
      className="kind-sample"
      style={{ width, height: HEIGHT }}
      data-moving={moving || undefined}
      aria-hidden="true"
    >
      <span style={strip} />
    </span>
  );
}
