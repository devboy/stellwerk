import type { CableSide } from '../model/cableInHand.ts';
import type { HandFull, RackTarget } from './rackGesture.ts';
import type { SceneProps } from './scene.ts';

/** What the hand is full of, for what a press means. */
export const handOf = ({ cableInHand, modulesInHand, desk }: SceneProps): HandFull =>
  cableInHand || desk?.cableInHand ? 'cable' : modulesInHand ? 'modules' : desk?.inHand ? 'thing' : 'empty';

/** What a press can do: the rack's own, and with a desk also what is done beside it. */
export function handlersOf(props: SceneProps) {
  const { desk } = props;
  if (!desk) return props;
  return {
    ...props,
    // A thing of the desk in the hand is put down and put back by the same presses as modules.
    ...(desk.inHand && { onPutDown: desk.onPutThing, onPutBack: desk.onPutBackThing }),
    onDeskClick: desk.onDeskClick,
    onPullPlug: (cableId: string, side: CableSide) =>
      desk.cables.some(({ id }) => id === cableId)
        ? desk.onPullDeskPlug(cableId, side)
        : props.onPullPlug(cableId, side),
    turnOf: (target: RackTarget) => (target.on === 'desk' ? desk.deskTurnOf(target.at) : props.turnOf(target)),
    onClear() {
      props.onClear();
      desk.onDeskClick({ on: 'desk' }, false);
    },
  };
}

/** Where on the board the desk has something floating: beside the chosen thing, at its selected cable, and the +. */
