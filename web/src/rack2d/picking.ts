import { choosePatchTarget, type CableTarget, type PlugTarget } from '../model/patchTarget';
import type { RackTarget } from '../views/rackGesture';
import type { CableSide } from '../model/cableInHand';
import type { DeskTarget } from '../views/desk';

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
export function pickAt(x: number, y: number, canvas: Element, how: { collecting: boolean; holding: boolean }): Picked {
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
  const chosen = choosePatchTarget({ jack, plug, cable, control, panel: panel?.target ?? null }, how);
  const found = [jack, plug, cable, control, panel].find(item => item && item.target === chosen);
  return found ? onDesk(found.target, found.element) : bodyAt(x, y, canvas);
}

/** The body of a thing, where nothing on it is in the way. */
function bodyAt(x: number, y: number, canvas: Element): Picked {
  for (const element of document.elementsFromPoint(x, y)) {
    const body = canvas.contains(element) && element.closest('[data-thing-body]');
    if (body)
      return {
        target: { on: 'desk', at: { on: 'thing', thing: body.getAttribute('data-thing-body')! } },
        element: body,
      };
  }
  return PICKED_NOTHING;
}

/** What is found on another thing of the desk, or on a cable between things, is told to the desk. */
function onDesk(target: RackTarget, element: Element): Picked {
  if (element.closest('[data-desk-cables]')) {
    if (target.on === 'cable') return { target: { on: 'desk', at: { on: 'cable', cable: target.cableId } }, element };
    if (target.on === 'plug')
      return { target: { on: 'desk', at: { on: 'plug', cable: target.cableId, side: target.side } }, element };
  }
  const thing = element.closest('[data-thing-id]');
  if (!thing) return { target, element };
  const id = thing.getAttribute('data-thing-id')!,
    rack = thing.getAttribute('data-thing-kind') === 'rack';
  const at: DeskTarget =
    target.on === 'jack' || target.on === 'control'
      ? { on: target.on, thing: id, instance: rack ? target.instanceId : undefined, id: target.id }
      : { on: 'thing', thing: id };
  return { target: { on: 'desk', at }, element };
}

/** What a single element stands for, for activation without a pointer. */
export function targetOfElement(element: Element): RackTarget {
  const found = moduleTarget(element);
  return found ? onDesk(found.target, found.element).target : { on: 'nothing' };
}
