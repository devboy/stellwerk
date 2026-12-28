import type { Endpoint } from '../../generated/contracts';
import type { Patched, Placed } from '../../model/patched';
import { scaled } from '../../design';
import { panelImageURL } from '../../client/assetURL';
import { useAskingAgain } from '../../views/useAskingAgain';
import { BLANK_PANEL } from '../../views/blankFace';
import { HP_MM } from '../../generated/contracts.ts';
import { indexProject } from '../../model/projectIndex';

/** As large as in the stylesheet. */
const VIEW_MM = 26,
  SIZE_PX = 132;

/** A module this much smaller than the stretch between the two is hard to make out when both are in the picture. */
const TINY = 0.11;
/** From the rack to the desk is about this far. */
const TO_THE_DESK_HP = 150;

export function isTiny(project: Placed, instanceIds: readonly string[], id: string): boolean {
  const { definitionOf, placements } = indexProject(project),
    hpOf = (item: string) => definitionOf(item)?.hp ?? 0;
  const placed = instanceIds.flatMap(item => placements.get(item) ?? []);
  if (placed.length && placed.length < instanceIds.length) return hpOf(id) / TO_THE_DESK_HP < TINY;
  const ends = placed.flatMap(({ instanceId, xHp }) => [xHp, xHp + hpOf(instanceId)]);
  return ends.length > 2 && hpOf(id) / (Math.max(...ends) - Math.min(...ends)) < TINY;
}

/** The jack and what is printed around it, straight from the picture of the panel. Of a missing module, the blank one. Nothing without either. */
export function JackCloseUp({
  project,
  jack: { instanceId, portId },
  color,
}: {
  project: Patched;
  jack: Endpoint;
  color?: string;
}) {
  const { instances, definitionOf } = indexProject(project),
    instance = instances.get(instanceId),
    definition = definitionOf(instanceId),
    port = definition?.ports.find(({ id }) => id === portId);
  const href = definition && panelImageURL(definition, (scaled(SIZE_PX) / VIEW_MM) * window.devicePixelRatio);
  const again = useAskingAgain();
  if (!definition || !port || (!href && !definition.standIn)) return null;
  const width = definition.hp * HP_MM,
    turned = instance?.rotationDeg === 180;
  return (
    <svg
      className="guide-close-up"
      viewBox={`${port.xMm - VIEW_MM / 2} ${port.yMm - VIEW_MM / 2} ${VIEW_MM} ${VIEW_MM}`}
      aria-hidden="true"
    >
      {href ? (
        <g transform={turned ? `rotate(180 ${port.xMm} ${port.yMm})` : undefined}>
          <image
            key={again.attempt}
            href={href}
            width={width}
            height={definition.panelHeightMm}
            onError={again.failed}
          />
        </g>
      ) : (
        <>
          <rect
            x={port.xMm - VIEW_MM / 2}
            y={port.yMm - VIEW_MM / 2}
            width={VIEW_MM}
            height={VIEW_MM}
            fill={BLANK_PANEL.fill}
          />
          <circle cx={port.xMm} cy={port.yMm} r="3" fill="#161718" />
          <text x={port.xMm} y={port.yMm - 7} fill={BLANK_PANEL.words} stroke="none" fontSize="3" textAnchor="middle">
            {port.label}
          </text>
        </>
      )}
      <circle cx={port.xMm} cy={port.yMm} r={(port.diameterMm ?? 6) / 2 + 1.6} stroke={color} />
    </svg>
  );
}
