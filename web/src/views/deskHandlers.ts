import type { RackTarget } from './rackGesture.ts';
import type { SceneProps } from './scene.ts';

/** What a press can do: the rack's own, and with a desk also what is done beside it. */
export function handlersOf(props: SceneProps) {
  const { desk } = props;
  if (!desk) return props;
  return {
    ...props,
    onDeskClick: desk.onDeskClick,
    turnOf: (target: RackTarget) => (target.on === 'desk' ? desk.deskTurnOf(target.at) : props.turnOf(target)),
    onClear() {
      props.onClear();
      desk.onDeskClick({ on: 'desk' }, false);
    },
  };
}

/** Where on the board the desk has something floating: beside the chosen thing, at its selected cable, and the +. */
