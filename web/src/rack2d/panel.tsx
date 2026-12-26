import { memo, useEffect, useMemo, useState, type ReactNode } from 'react';
import type { Control, Definition, Instance, Port } from '../generated/contracts';
import { slotTravel } from '../hardware/controlFootprint';
import { isMappedPanelAsset, isPanelDrawing, panelAssetURL } from '../client/assets';
import { concentricControlRings } from '../hardware/concentricControls';
import { slotBody, type AnchorOutline } from '../hardware/controlOutline';
import { resolveControlPhysicalType } from '../hardware/controlPhysicalType';
import { leanAt, pointerAt, showsValue } from '../hardware/controlPose';
import { isIndependentPhysicalControl, resolveControlPhysicalSite } from '../hardware/physicalControlBinding';
import { BLANK_PANEL } from '../views/blankFace';
import { panelPoint } from '../hardware/panelPoint';
import { handleAnchorKey, type Activate } from './anchorKeys';
import { AnchorLabels } from './AnchorLabels';
import { CONCENTRIC_RADIUS_SCALE, controlGlyph, jackGlyph, slotGlyph } from './glyphs';
import { OutlineShape } from './OutlineShape';
import { outlinesOf } from './outlines';
import { PanelPhoto } from './panelPhoto';
import { PlainFace } from './PlainFace';
import { portVisualKind } from './portVisualKind';
import { moduleSize } from './rackLayout';

export type PanelLook = {
  photoHref?: string;
  faceplateOpacity: number;
  /** Size of the names beside jacks and controls, or 0 for none. */ labelFontMm: number;
};

type Props = {
  instance: Instance;
  definition: Definition;
  look: PanelLook;
  location: 'rack' | 'bench';
  /** Its jacks and controls can be reached with the keyboard. */
  selected: boolean;
  pendingPortId: string | null;
  chosenPortId: string | null;
  focusedControlId: string | null;
  activate: Activate;
};

/** How long a photograph may take before the parts are drawn in its place. */
const LATE_MS = 300;

/** Dark enough for the schematic's light glyphs, but still recognisable as black, silver or white. */
function panelColour({ finish = '', standIn }: Definition) {
  if (standIn) return BLANK_PANEL.fill;
  if (/black|dark|charcoal/i.test(finish)) return '#2d3032';
  if (/silver|aluminium|aluminum|natural|brushed/i.test(finish)) return '#c5c1b8';
  return /white|cream|ivory/i.test(finish) ? '#d8d5c9' : '#34434a';
}

/** Outer rings first, so that the knob in the middle stays on top of them. */
function inDrawOrder(definition: Definition) {
  const controls = definition.controls.filter(isIndependentPhysicalControl),
    rings = concentricControlRings(controls);
  const ringed = [...rings.keys()].reverse().flatMap(id => controls.find(control => control.id === id) ?? []);
  return { rings, controls: [...controls.filter(control => !rings.has(control.id)), ...ringed] };
}

/** Marks where the control stands in its slot, along with the slot's own highlight. */
function SlotCap({ outline: { body, cap }, travel }: { outline: AnchorOutline; travel: number }) {
  if (!cap || body.shape !== 'rect') return null;
  const reach = 2 * (travel - 0.5) * (body.halfHeightMm - cap.halfHeightMm);
  return (
    <rect
      x={-cap.halfWidthMm}
      y={-reach - cap.halfHeightMm}
      width={cap.halfWidthMm * 2}
      height={cap.halfHeightMm * 2}
      rx=".6"
      className="rack2d-cap"
      transform={body.angleDeg ? `rotate(${body.angleDeg})` : undefined}
    />
  );
}

function RackPanelImpl({
  instance,
  definition,
  look,
  location,
  selected,
  pendingPortId,
  chosenPortId,
  focusedControlId,
  activate,
}: Props) {
  const { photoHref, faceplateOpacity, labelFontMm } = look;
  const wantsPhoto = !!photoHref && faceplateOpacity > 0;
  const [arrived, setArrived] = useState(false),
    [late, setLate] = useState(false);
  useEffect(() => {
    if (!wantsPhoto) setArrived(false);
  }, [wantsPhoto]);
  // A photograph that is there at once replaces nothing; only one that takes a while is stood in for.
  useEffect(() => {
    if (arrived) return;
    const timer = setTimeout(() => setLate(true), LATE_MS);
    return () => clearTimeout(timer);
  }, [arrived]);
  const outlines = outlinesOf(definition);
  const { rings, controls } = useMemo(() => inDrawOrder(definition), [definition]);
  const { width, height } = moduleSize(definition),
    clipId = `rack-panel-${instance.id.replace(/[^\w-]/g, '-')}`;
  const blended = arrived && isMappedPanelAsset(definition) && faceplateOpacity < 1;
  const bare = arrived && !blended && isPanelDrawing(definition),
    plain = !panelAssetURL(definition);
  // Until the photograph is there, the parts are drawn on the panel's own colour.
  const glyphs = !wantsPhoto || (!arrived && late) || blended || bare;
  const focusedSite = focusedControlId ? resolveControlPhysicalSite(definition.controls, focusedControlId) : null;
  const first = definition.ports[0] ?? controls[0],
    turned = instance.rotationDeg === 180;

  const site = (
    kind: 'port' | 'control',
    anchor: Port | Control,
    outline: AnchorOutline | undefined,
    attributes: Record<string, unknown>,
    className: string,
    glyph: () => ReactNode,
  ) => {
    if (!outline) return null;
    const { xMm, yMm } = panelPoint(instance, definition, anchor);
    // The photograph shows a control as it once stood. One that is written down is drawn over it, where it stands now.
    const set = !glyphs && kind === 'control' && showsValue(anchor as Control, instance.values[anchor.id]);
    return (
      <g
        key={`${kind}-${anchor.id}`}
        className={`rack2d-anchor rack2d-${kind}${className}`}
        data-anchor-id={anchor.id}
        data-testid={`rack-${kind}-${instance.id}-${anchor.id}`}
        data-location={location}
        data-anchor-x-mm={xMm}
        data-anchor-y-mm={yMm}
        {...attributes}
        role="button"
        tabIndex={selected && (first === anchor || rings.has(anchor.id)) ? 0 : -1}
        transform={`translate(${xMm} ${yMm})`}
        onKeyDown={event =>
          handleAnchorKey(
            event,
            { on: kind === 'port' ? 'jack' : 'control', instanceId: instance.id, id: anchor.id },
            activate,
          )
        }
      >
        <g transform={turned ? 'rotate(180)' : undefined}>
          {(glyphs || set) && (
            <g pointerEvents="none" className={set ? 'on-drawing' : undefined}>
              {glyph()}
            </g>
          )}
          <OutlineShape outline={outline.highlight} />
          {kind === 'control' && <SlotCap outline={outline} travel={slotTravel(anchor as Control, instance)} />}
        </g>
      </g>
    );
  };

  return (
    <g className="rack2d-panel-instance" data-instance-id={instance.id} data-location={location}>
      <defs>
        <clipPath id={clipId}>
          <rect width={width} height={height} rx="1" />
        </clipPath>
      </defs>
      <rect
        width={width}
        height={height}
        rx="1"
        className="rack2d-panel"
        data-finish={definition.finish ?? 'unverified'}
        data-annotation-status={definition.annotationStatus ?? 'unannotated'}
        style={{ fill: panelColour(definition) }}
      />
      {wantsPhoto && (
        <PanelPhoto
          href={photoHref}
          width={width}
          height={height}
          opacity={faceplateOpacity}
          clipPath={`url(#${clipId})`}
          transform={turned ? `rotate(180 ${width / 2} ${height / 2})` : undefined}
          onLoad={() => setArrived(true)}
        />
      )}
      <g className={`rack2d-panel-glyphs${blended ? ' over-photo' : bare ? ' on-drawing' : ''}`}>
        {definition.ports.map(port => {
          const outline = outlines.ports.get(port.id),
            kind = portVisualKind(port);
          return site(
            'port',
            port,
            outline,
            {
              'data-visual-kind': kind,
              'aria-label': `${definition.manufacturer} ${definition.model}, ${kind} ${port.label}`,
            },
            pendingPortId === port.id ? ' pending' : chosenPortId === port.id ? ' chosen' : '',
            () => jackGlyph(outline!.body, kind, port.color),
          );
        })}
        {controls.map(control => {
          const outline = outlines.controls.get(control.id),
            physicalType = resolveControlPhysicalType(control),
            ring = rings.get(control.id) ?? null,
            focused = focusedSite?.id === control.id;
          return site(
            'control',
            control,
            outline,
            {
              'aria-label': `${definition.manufacturer} ${definition.model}, ${control.kind} ${control.label}`,
              'data-concentric-control': ring ? 'true' : undefined,
              'data-physical-type': physicalType ?? undefined,
              'data-physical-site-focused': focused ? 'true' : undefined,
            },
            focused ? ' chosen' : '',
            () => {
              const { body } = outline!,
                slot = slotBody(definition, control, rings);
              if (slot) return slotGlyph(slot, slotTravel(control, instance), control.color);
              return body.shape === 'circle'
                ? controlGlyph(control, body.radiusMm * (ring ? CONCENTRIC_RADIUS_SCALE : 1), ring, physicalType, {
                    turn: pointerAt(control, instance.values[control.id]),
                    lean: leanAt(control, instance.values[control.id]),
                  })
                : null;
            },
          );
        })}
        {plain && <PlainFace instance={instance} definition={definition} />}
        {labelFontMm > 0 && glyphs && !blended && !bare && !plain && (
          <AnchorLabels instance={instance} definition={definition} outlines={outlines} fontMm={labelFontMm} />
        )}
      </g>
    </g>
  );
}

export const RackPanel = memo(RackPanelImpl, (before, after) => {
  const { look: lookBefore, ...restBefore } = before,
    { look: lookAfter, ...restAfter } = after;
  const same = <T extends object>(a: T, b: T) => (Object.keys(b) as (keyof T)[]).every(key => a[key] === b[key]);
  return same(lookBefore, lookAfter) && same(restBefore, restAfter);
});
