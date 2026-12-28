import type { Control } from '../generated/contracts';
import type { ConcentricControlRing } from '../hardware/concentricControls';
import type { ControlPhysicalType } from '../hardware/controlPhysicalType';
import { detentAngles } from '../hardware/controlPose';
import { BLACK_CAP, JACK_NUT_SHARE, markOn } from '../hardware/hardwareColor';
import type { Outline } from '../hardware/controlOutline';
import { travelDeg, type Slot } from '../hardware/controlFootprint';

// Shared layouts use diameter/2; .84 matches the .42 of the diameter that single knobs are drawn with.
export const CONCENTRIC_RADIUS_SCALE = 0.84;

export function slotGlyph({ angleDeg, width, length, capWidth, capLength }: Slot, travel: number, color?: string) {
  return (
    <g className="rack2d-slot" transform={angleDeg ? `rotate(${angleDeg})` : undefined}>
      <rect x={-width / 2} y={-length / 2} width={width} height={length} rx=".6" className="rack2d-slot-track" />
      <rect
        x={-capWidth / 2}
        y={(0.5 - travel) * (length - capLength) - capLength / 2}
        width={capWidth}
        height={capLength}
        rx=".6"
        className="rack2d-slot-cap"
        style={color ? { fill: color } : undefined}
      />
    </g>
  );
}

export function controlGlyph(
  control: Control,
  radius: number,
  concentric: ConcentricControlRing | null,
  physicalType: ControlPhysicalType | null,
  { turn, lean }: { turn: number; lean: number | null },
) {
  const turned = turn ? `rotate(${(turn * 180) / Math.PI})` : undefined;
  // A stated cap colour shows on the knob, with a pointer that can be seen on it.
  const cap = control.color ? { fill: control.color } : undefined,
    pointer = control.color ? { stroke: markOn(control.color) } : undefined;
  if (control.kind === 'switch' && physicalType === 'rotary-selector') {
    return (
      <g className="rack2d-rotary-selector">
        <circle r={radius * 0.72} className="rack2d-knob rack2d-rotary-selector-face" style={cap} />
        {detentAngles(control).map((fromTop, index) => {
          const angle = fromTop - Math.PI / 2;
          const inner = radius * 0.84,
            outer = radius * 1.04;
          return (
            <line
              key={index}
              x1={Math.cos(angle) * inner}
              y1={Math.sin(angle) * inner}
              x2={Math.cos(angle) * outer}
              y2={Math.sin(angle) * outer}
              className="rack2d-rotary-detent"
            />
          );
        })}
        <line
          x1="0"
          y1="0"
          x2="0"
          y2={-radius * 0.58}
          transform={turned}
          className="rack2d-knob-indicator"
          style={pointer}
        />
      </g>
    );
  }
  // A lever that isn't known to stand anywhere is drawn at a slant. One that is, turned the way it travels.
  if (control.kind === 'switch')
    return (
      <g>
        <circle
          r={radius * 0.72}
          className="rack2d-knob"
          style={control.nutColor ? { fill: control.nutColor } : undefined}
        />
        <line
          x1="0"
          y1="0"
          x2={lean === null ? radius * 0.4 : 0}
          y2={-radius * (lean === null ? 0.62 : lean * 0.74)}
          transform={lean !== null && travelDeg(control) ? `rotate(${travelDeg(control)})` : undefined}
          className="rack2d-switch-lever"
          style={control.color ? { stroke: control.color } : undefined}
        />
      </g>
    );
  if (control.kind === 'joystick')
    return (
      <g>
        <circle r={radius} className="rack2d-knob" />
        <circle r={radius * 0.56} className="rack2d-joystick-boot" />
        <circle r={radius * 0.3} className="rack2d-joystick-stick" style={{ fill: BLACK_CAP }} />
      </g>
    );
  if (control.kind === 'touchpoint') return <circle r={radius} className="rack2d-touchpoint" />;
  if (control.kind === 'button' && physicalType === 'touchpad') {
    const size = radius * 1.56;
    const corner = radius * 0.2;
    return (
      <g className="rack2d-touchpad">
        <rect x={-size / 2} y={-size / 2} width={size} height={size} rx={corner} className="rack2d-touchpad-fill" />
        <rect x={-size / 2} y={-size / 2} width={size} height={size} rx={corner} className="rack2d-touchpad-outline" />
      </g>
    );
  }
  if (control.kind === 'button') return <circle r={radius * 0.78} className="rack2d-button" />;
  if (concentric && concentric.innerRadiusMm > 0) {
    const innerRadius = concentric.innerRadiusMm * CONCENTRIC_RADIUS_SCALE;
    const strokeWidth = radius - innerRadius;
    const className =
      control.kind === 'encoder'
        ? 'rack2d-knob rack2d-encoder rack2d-concentric-ring'
        : 'rack2d-knob rack2d-concentric-ring';
    return (
      <g>
        <circle
          r={innerRadius + strokeWidth / 2}
          strokeWidth={strokeWidth}
          className={className}
          style={control.color ? { stroke: control.color } : undefined}
        />
        <line
          x1="0"
          y1={-innerRadius}
          x2="0"
          y2={-radius}
          transform={turned}
          className="rack2d-knob-indicator"
          style={pointer}
        />
      </g>
    );
  }
  return (
    <g>
      <circle
        r={radius}
        className={control.kind === 'encoder' ? 'rack2d-knob rack2d-encoder' : 'rack2d-knob'}
        style={cap}
      />
      <line
        x1="0"
        y1="0"
        x2="0"
        y2={-radius + 2}
        transform={turned}
        className="rack2d-knob-indicator"
        style={pointer}
      />
    </g>
  );
}

/** A bare pin: a small dot in a thin ring, which no one takes for a jack. */
export function pinGlyph(body: Outline, color?: string) {
  if (body.shape !== 'circle') return null;
  return (
    <>
      <circle r={body.radiusMm} className="rack2d-pin-ring" style={{ stroke: color }} />
      <circle r={body.radiusMm * 0.45} className="rack2d-pin" />
    </>
  );
}

export function jackGlyph(body: Outline, color?: string) {
  if (body.shape !== 'circle') return null;
  const radius = body.radiusMm;
  const nut = color ? radius * JACK_NUT_SHARE : radius;
  return (
    <>
      {color && <circle r={radius} className="rack2d-jack-collar" style={{ fill: color }} />}
      <circle r={nut} className="rack2d-jack" />
      <circle r={nut * 0.44} className="rack2d-jack-hole" />
    </>
  );
}
