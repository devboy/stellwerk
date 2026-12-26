import type { ReactNode, SVGProps } from 'react';
import { HP_MM, type Control, type Definition, type Instance } from '../generated/contracts';
import type { ConcentricControlRing } from '../hardware/concentricControls';
import { travelDeg, type Slot } from '../hardware/controlFootprint';
import { isRound, takesSlot } from '../hardware/controlPhysicalType';
import { asDrawn, leanAt, turnAt, wayTo } from '../hardware/controlPose';

/** The picture of the panel, and of a drawn faceplate the one without the hardware. */
export type FacePictures = { full: string; bare?: string; opacity: number };

type Props = {
  face: FacePictures;
  id: string;
  definition: Definition;
  control: Control;
  value: Instance['values'][string];
  radius: number;
  ring: ConcentricControlRing | null;
  slot: Slot | null;
  /** Drawn where the picture has no hardware to take away, as on a photograph. */
  fallback(): ReactNode;
};

/** The panel picture, placed so that the control stands at the origin. */
function Picture({
  definition,
  control,
  href,
  ...more
}: Pick<Props, 'definition' | 'control'> & SVGProps<SVGImageElement>) {
  return (
    <image
      href={href}
      x={-control.xMm}
      y={-control.yMm}
      width={definition.hp * HP_MM}
      height={definition.panelHeightMm}
      preserveAspectRatio="xMidYMid meet"
      {...more}
    />
  );
}

/** A lever on its nut, as the faceplates draw it. `lean` runs from -1 to 1 along the travel. */
function Lever({ radius, lean, control }: { radius: number; lean: number; control: Control }) {
  const tip = -radius * 0.82 * lean;
  return (
    <g transform={`rotate(${travelDeg(control)})`}>
      <circle r={radius * 0.98} className="rack2d-nut" />
      <circle r={radius * 0.4} fill="#2b2e31" />
      <line y2={tip} stroke={control.color ?? '#7d8082'} strokeWidth={radius * 0.56} strokeLinecap="round" />
      <circle cy={tip} r={radius * 0.38} fill={control.color ?? '#c3c4c2'} />
      <circle cx={-radius * 0.1} cy={tip - radius * 0.12} r={radius * 0.09} fill="#fff" />
    </g>
  );
}

/**
 * A control that stands elsewhere than the picture of its panel shows it. The knob and the cap are the picture's own,
 * turned or moved, so that they keep their colour and shape.
 */
export function TurnedControl({ face, id, definition, control, value, radius, ring, slot, fallback }: Props) {
  const drawn = asDrawn(control),
    picture = { definition, control, opacity: face.opacity };
  if (isRound(control)) {
    const turn = turnAt(control, value);
    if (turn === null || turn === drawn.turn) return null;
    // A numbered dial stays where it is under its knob, and a pointer on a lug stands out from the rim.
    const reach = radius * (control.skirt?.ink ? control.skirt.knob : control.mark === 'lug' ? 1.25 : 1),
      inner = ring?.innerRadiusMm ?? 0;
    const circle = (r: number) => `M${-r} 0a${r} ${r} 0 1 0 ${2 * r} 0a${r} ${r} 0 1 0 ${-2 * r} 0Z`;
    return (
      <>
        <clipPath id={id}>
          <path d={circle(reach) + (inner ? circle(inner) : '')} clipRule="evenodd" />
        </clipPath>
        <g clipPath={`url(#${id})`}>
          <g transform={`rotate(${((turn - drawn.turn) * 180) / Math.PI})`}>
            <Picture {...picture} href={face.full} />
          </g>
        </g>
      </>
    );
  }
  if (takesSlot(control) && slot) {
    const travel = wayTo(control, value);
    if (travel === null || travel === drawn.travel) return null;
    if (!face.bare) return fallback();
    const { angleDeg, length, capWidth, capLength } = slot,
      rest = (0.5 - drawn.travel) * (length - capLength),
      moved = (drawn.travel - travel) * (length - capLength),
      turned = angleDeg ? `rotate(${angleDeg})` : undefined,
      radians = (angleDeg * Math.PI) / 180;
    return (
      <>
        {/* The shade of the cap falls a little below and beside it. */}
        <clipPath id={`${id}-rest`}>
          <rect
            x={-capWidth / 2 - 0.4}
            y={rest - capLength / 2 - 0.3}
            width={capWidth + 1.2}
            height={capLength + 1.2}
            transform={turned}
          />
        </clipPath>
        <clipPath id={`${id}-cap`}>
          <rect
            x={-capWidth / 2}
            y={rest - capLength / 2}
            width={capWidth}
            height={capLength}
            rx="0.6"
            transform={turned}
          />
        </clipPath>
        <g clipPath={`url(#${id}-rest)`}>
          <Picture {...picture} href={face.bare} />
        </g>
        <g transform={`translate(${-Math.sin(radians) * moved} ${Math.cos(radians) * moved})`}>
          <g clipPath={`url(#${id}-cap)`}>
            <Picture {...picture} href={face.full} />
          </g>
        </g>
      </>
    );
  }
  const lean = leanAt(control, value);
  if (lean === null || lean === drawn.lean) return null;
  // A rocker pressed the other way is its own picture, mirrored along the travel.
  if (control.keycap) {
    if (lean <= 0) return null;
    const { widthMm, heightMm } = control.keycap,
      angle = travelDeg(control);
    return (
      <>
        <clipPath id={id}>
          <rect x={-widthMm / 2} y={-heightMm / 2} width={widthMm} height={heightMm} />
        </clipPath>
        <g clipPath={`url(#${id})`}>
          <g transform={`rotate(${angle}) scale(1 -1) rotate(${-angle})`}>
            <Picture {...picture} href={face.full} />
          </g>
        </g>
      </>
    );
  }
  if (!face.bare) return fallback();
  return (
    <>
      <clipPath id={id}>
        <circle r={radius * 1.3} />
      </clipPath>
      <g clipPath={`url(#${id})`}>
        <Picture {...picture} href={face.bare} />
      </g>
      <Lever radius={radius} lean={lean} control={control} />
    </>
  );
}
