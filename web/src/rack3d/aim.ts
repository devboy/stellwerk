import * as THREE from 'three';
import { patchOf } from '../views/scene.ts';
import { scaled } from '../design/scale.ts';
import type { CableSide } from '../model/cableInHand.ts';
import { choosePatchTarget, type PlugTarget } from '../model/patchTarget.ts';
import { jackOf, type RackTarget } from '../views/rackGesture.ts';
import type { Pointed } from '../views/scene.ts';
import { pickCables } from './cablePicker.ts';
import { holderReach } from './pickOrder.ts';
import type { HoverTarget, PointerWorld } from './pointerInput.ts';

export const PICK_SLOP_PX = 7;
/** With a cable in hand only jacks matter, so the plug snaps to them from further off. */
export const SNAP_PX = 20;
/** Cables lie on panels and on each other; this much in front of one doesn't hide it. */
const CABLE_DEPTH_TOLERANCE_MM = 4;

export type AimWorld = Pick<
  PointerWorld,
  'canvas' | 'rig' | 'picker' | 'props' | 'unseen' | 'cables' | 'topPlug' | 'plugUnder' | 'holder' | 'gripOn'
>;
export type Aimed = Pointed & {
  hover: HoverTarget | null;
  /** On the plug itself, and not only near it. */ onPlug: boolean;
};

/**
 * What a ray from the pointer is on. `collecting` prefers cables, to add them to those selected; `dragged` says that
 * something is carried or pulled, which goes only where it is let go.
 */
export function aimAlong(world: AimWorld, ray: THREE.Ray, collecting: boolean, dragged: boolean): Aimed {
  const { canvas, rig, picker } = world,
    { cableInHand, presentation } = world.props(),
    project = patchOf(world.props());
  const picked3d = picker.pick(
    ray,
    rig.pixelReach(scaled(cableInHand ? SNAP_PX : PICK_SLOP_PX), canvas.clientHeight),
    cableInHand ? 'jacks' : 'all',
  );
  const seen = <Hit extends { panel: { instanceId: string } }>(hit: Hit | null) =>
    hit && !world.unseen(hit.panel.instanceId) ? hit : null;
  const found = seen(picked3d.site),
    surface = seen(picked3d.surface);
  // With a cable in the hand the jack whose ring is under the pointer wins, whatever stands in front of it.
  // A drag may end anywhere, so there nothing counts that is only close by.
  const ring = cableInHand && seen(picker.ring(ray)),
    site = ring || (found?.exact || !(cableInHand && dragged) ? found : null);
  const front = Math.min(surface?.distance ?? Infinity, picker.blockerDistance(ray));
  const picked =
    presentation.cables === 'none'
      ? { plug: null, cable: null }
      : pickCables(
          ray,
          rig.pixelReach(1, canvas.clientHeight),
          world.cables(),
          distance => distance > front + CABLE_DEPTH_TOLERANCE_MM,
        );
  // What hangs in the holder is taken where nothing is in front of it, a cable that the pointer would choose included. A
  // jack that is wanted goes before both.
  const loose = ring ? null : world.holder(ray, holderReach(front, picked, !!cableInHand));
  if (loose) {
    const offer = { color: loose.color, lead: loose.lead };
    return { target: { on: 'holder', ...offer }, gripOn: () => null, onPlug: false, hover: { holder: offer } };
  }
  const moduleId = surface?.panel.instanceId,
    turned = project.instances.find(({ id }) => id === moduleId)?.rotationDeg === 180;
  const local = surface && surface.panel.object.worldToLocal(surface.point.clone());
  const hover: HoverTarget | null = site
    ? { instanceId: site.panel.instanceId, site: { kind: site.site.kind, id: site.site.id } }
    : moduleId
      ? { instanceId: moduleId }
      : null;
  const panel: RackTarget = moduleId ? { on: 'panel', instanceId: moduleId } : { on: 'nothing' };
  const part = site && {
    target: {
      on: site.site.kind === 'port' ? 'jack' : 'control',
      instanceId: site.panel.instanceId,
      id: site.site.id,
    } as const,
    exact: site.exact,
  };
  const plugTarget = (cableId: string, side: CableSide): PlugTarget | null => {
    const cable = project.patch.connections.find(({ id }) => id === cableId);
    return cable ? { on: 'plug', cableId, side, endpoint: cable[side] } : null;
  };

  const jack = part?.target.on === 'jack' ? part : null,
    taken = jack && world.topPlug(jackOf(jack.target)!);
  const plug = picked.plug
    ? { target: plugTarget(picked.plug.cableId, picked.plug.side), exact: picked.plug.exact }
    : taken && { target: taken, exact: jack.exact };
  const drawn = plug || (cableInHand && dragged) ? world.plugUnder(ray) : null,
    inFront = drawn && drawn.distance < Math.min(front, site?.exact ? site.distance : Infinity) ? drawn : null;
  const chosen = choosePatchTarget<RackTarget, RackTarget>(
    {
      jack: taken ? null : jack,
      plug: plug?.target ? { target: plug.target, exact: plug.exact } : null,
      control: part?.target.on === 'control' ? part : null,
      panel,
      cable:
        picked.cable && !cableInHand
          ? { target: { on: 'cable', cableId: picked.cable.cableId }, exact: picked.cable.exact }
          : null,
    },
    { collecting, holding: !!cableInHand },
  );
  // Beside all rings, what is dragged goes exactly where the pointer is: onto a plug as it is drawn, or onto a jack.
  const target: RackTarget = ring
    ? taken || jack!.target
    : cableInHand && dragged
      ? (inFront && plugTarget(inFront.cableId, inFront.side)) || taken || jack?.target || panel
      : chosen;
  // With a cable in hand only the jacks it could go into count.
  const reachable = !cableInHand || jackOf(target);
  // A drag takes a plug only by what can be seen of it, and only where nothing else is in front.
  const onPlug =
    !!inFront && target.on === 'plug' && inFront.cableId === target.cableId && inFront.side === target.side;
  const held = ray.clone(),
    onFront = local
      ? turned
        ? { x: surface!.panel.width - local.x, y: surface!.panel.height + local.y }
        : { x: local.x, y: -local.y }
      : null;
  return {
    target,
    onPlug,
    gripOn: id => world.gripOn(held, id) ?? (id === moduleId ? onFront : null),
    hover: reachable ? (hoverOn(world, target, ray, picked.plug ?? picked.cable) ?? hover) : null,
  };
}

/** Plugs and cables have more to say than the panel behind them. */
function hoverOn(
  world: AimWorld,
  target: RackTarget,
  ray: THREE.Ray,
  picked: { distance: number } | null,
): HoverTarget | null {
  const at = () => ray.at(picked?.distance ?? 0, new THREE.Vector3());
  if (target.on === 'cable') return { cable: { id: target.cableId, at: at() } };
  if (target.on !== 'plug') return null;
  const { cableId, side, endpoint } = target;
  return {
    instanceId: endpoint.instanceId,
    site: { kind: 'port', id: endpoint.portId },
    ...(!world.props().cableInHand && { cable: { id: cableId, side, at: at() } }),
  };
}
