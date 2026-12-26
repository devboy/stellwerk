import { choosePatchTarget, type CableTarget, type PlugTarget } from '../model/patchTarget';
import type { RackTarget } from '../views/rackGesture';
import type { CableSide } from '../model/cableInHand';

/** What the pointer is on, and the element that shows it. */
export type Picked = { target: RackTarget; element: Element | null };

export const PICKED_NOTHING: Picked = { target: { on: 'nothing' }, element: null };

type OnModule = Extract<RackTarget, { instanceId: string }>;

function moduleTarget(element: Element): { target: OnModule; element: Element } | null {
  const module = element.closest('[data-instance-id]'),
    instanceId = module?.getAttribute('data-instance-id');
  if (!module || !instanceId) return null;
  const anchor = element.closest('[data-anchor-id]'),
    id = anchor?.getAttribute('data-anchor-id'),
    on = { instanceId };
  if (anchor && id)
    return {
      target: { on: anchor.classList.contains('rack2d-port') ? 'jack' : 'control', id, ...on },
      element: anchor,
    };
  return { target: { on: 'panel', ...on }, element: module };
}

function plugTarget({ dataset }: SVGElement): PlugTarget {
  return {
    on: 'plug',
    cableId: dataset.cableId!,
    side: dataset.side as CableSide,
    endpoint: { instanceId: dataset.jackInstance!, portId: dataset.jackPort! },
  };
}

/** Chooses among everything that lies on top of each other at one place. */
export function pickAt(x: number, y: number, canvas: Element, collecting: boolean): Picked {
  type Found<T> = { target: T; exact: boolean; element: Element };
  let jack: Found<OnModule> | undefined, control: Found<OnModule> | undefined, panel: Found<OnModule> | undefined;
  let plug: Found<PlugTarget> | undefined, cable: Found<CableTarget> | undefined;
  for (const element of document.elementsFromPoint(x, y)) {
    if (!canvas.contains(element)) continue;
    const onPlug = element.closest<SVGElement>('[data-plug]'),
      onCable = element.closest('[data-connection-id]');
    if (onPlug || onCable) {
      if (onPlug) plug ??= { target: plugTarget(onPlug), exact: true, element: onPlug };
      else if (!cable?.exact)
        cable = {
          target: { on: 'cable', cableId: onCable!.getAttribute('data-connection-id')! },
          exact: element.classList.contains('rack2d-cable-edge'),
          element: onCable!,
        };
      continue;
    }
    const module = moduleTarget(element);
    if (!module) continue;
    const found = { ...module, exact: true };
    if (module.target.on === 'jack') jack ??= found;
    else if (module.target.on === 'control') control ??= found;
    else panel ??= found;
  }
  const chosen = choosePatchTarget({ jack, plug, cable, control, panel: panel?.target ?? null }, collecting);
  const found = [jack, plug, cable, control, panel].find(item => item && item.target === chosen);
  return found ?? PICKED_NOTHING;
}

/** What a single element stands for, for activation without a pointer. */
export function targetOfElement(element: Element): RackTarget {
  return moduleTarget(element)?.target ?? { on: 'nothing' };
}
