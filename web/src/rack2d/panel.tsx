import { memo, useEffect, useId, useMemo, useState, type ReactNode } from 'react';
import type { Control, Definition, Instance, Port } from '../generated/contracts';
import { slotTravel } from '../hardware/controlFootprint';
import { isMappedPanelAsset, isPanelDrawing, panelAssetURL, panelPicture } from '../client/assets';
import { concentricControlRings } from '../hardware/concentricControls';
import { slotBody, smallerOnTop, type AnchorOutline } from '../hardware/controlOutline';
import { controlKindName, resolveControlPhysicalType } from '../hardware/controlPhysicalType';
import { leanAt, pointerAt, showsValue } from '../hardware/controlPose';
import { isIndependentPhysicalControl, resolveControlPhysicalSite } from '../hardware/physicalControlBinding';
import { BLANK_PANEL } from '../views/blankFace';
import { panelPoint } from '../hardware/panelPoint';
import { handleAnchorKey, type Activate } from './anchorKeys';
import { AnchorLabels } from './AnchorLabels';
import { CONCENTRIC_RADIUS_SCALE, controlGlyph, jackGlyph, pinGlyph, slotGlyph } from './glyphs';
import { isPin, portNoun } from '../model/leads';
import { OutlineShape } from './OutlineShape';
import { outlinesOf } from './outlines';
import { PanelPhoto } from './panelPhoto';
import { PlainFace } from './PlainFace';
import { TurnedControl } from './TurnedControl';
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

/** Rings last; other parts that share a centre with the smaller one on top. */
function inDrawOrder(definition: Definition) {
  const controls = definition.controls.filter(isIndependentPhysicalControl),
    rings = concentricControlRings(controls);
  const ringed = [...rings.keys()].reverse().flatMap(id => controls.find(control => control.id === id) ?? []);
  const unringed = controls.filter(control => !rings.has(control.id));
  return { rings, controls: [...smallerOnTop(unringed, outlinesOf(definition).controls), ...ringed] };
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
    // Two things of a desk can hold a module of one name.
    clipId = `rack-panel-${useId().replace(/[^\w-]/g, '-')}`;
  const blended = arrived && isMappedPanelAsset(definition) && faceplateOpacity < 1;
  const drawing = arrived && !blended && isPanelDrawing(definition),
    plain = !panelAssetURL(definition);
  // Until the photograph is there, the parts are drawn on the panel's own colour.
  const glyphs = !wantsPhoto || (!arrived && late) || blended || drawing;
  const focusedSite = focusedControlId ? resolveControlPhysicalSite(definition.controls, focusedControlId) : null;
  const first = definition.ports[0] ?? controls[0],
    turned = instance.rotationDeg === 180;
  const picture = panelPicture(definition),
    bare = picture?.bare && (photoHref === picture.full ? picture.bare.full : picture.bare.display);

  const controlDrawing = (control: Control) => {
    const outline = outlines.controls.get(control.id)!,
      ring = rings.get(control.id) ?? null,
      slot = slotBody(definition, control, rings);
    if (slot) return slotGlyph(slot, slotTravel(control, instance), control.color);
    return outline.body.shape === 'circle'
      ? controlGlyph(
          control,
          outline.body.radiusMm * (ring ? CONCENTRIC_RADIUS_SCALE : 1),
          ring,
          resolveControlPhysicalType(control),
          {
            turn: pointerAt(control, instance.values[control.id]),
            lean: leanAt(control, instance.values[control.id]),
          },
        )
      : null;
  };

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
          {glyphs && <g pointerEvents="none">{glyph()}</g>}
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
      {/* The picture shows each control as it once stood. One that is noted is shown over it, where it stands now. */}
      {arrived && !glyphs && (
        <g pointerEvents="none">
          {controls.map(control => {
            const outline = outlines.controls.get(control.id);
            if (!outline || !showsValue(control, instance.values[control.id])) return null;
            const { xMm, yMm } = panelPoint(instance, definition, control);
            return (
              <g key={control.id} transform={`translate(${xMm} ${yMm})${turned ? ' rotate(180)' : ''}`}>
                <TurnedControl
                  face={{ full: photoHref!, bare, opacity: faceplateOpacity }}
                  id={`turned-${instance.id}-${control.id}`.replace(/[^\w-]/g, '-')}
                  definition={definition}
                  control={control}
                  value={instance.values[control.id]!}
                  radius={
                    control.diameterMm
                      ? control.diameterMm / 2
                      : outline.body.shape === 'circle'
                        ? outline.body.radiusMm
                        : 0
                  }
                  ring={rings.get(control.id) ?? null}
                  slot={slotBody(definition, control, rings)}
                  fallback={() => <g className="on-drawing">{controlDrawing(control)}</g>}
                />
              </g>
            );
          })}
        </g>
      )}
      <g className={`rack2d-panel-glyphs${blended ? ' over-photo' : drawing ? ' on-drawing' : ''}`}>
        {definition.ports.map(port => {
          const outline = outlines.ports.get(port.id);
          return site(
            'port',
            port,
            outline,
            {
              'aria-label': `${definition.manufacturer} ${definition.model}, ${portNoun(port)} ${port.label}`,
            },
            pendingPortId === port.id ? ' pending' : chosenPortId === port.id ? ' chosen' : '',
            () => (isPin(port) ? pinGlyph(outline!.body, port.color) : jackGlyph(outline!.body, port.color)),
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
              'aria-label': `${definition.manufacturer} ${definition.model}, ${controlKindName(control)} ${control.label}`,
              'data-concentric-control': ring ? 'true' : undefined,
              'data-physical-type': physicalType ?? undefined,
              'data-physical-site-focused': focused ? 'true' : undefined,
            },
            focused ? ' chosen' : '',
            () => controlDrawing(control),
          );
        })}
        {plain && <PlainFace instance={instance} definition={definition} />}
        {labelFontMm > 0 && glyphs && !blended && !drawing && !plain && (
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
