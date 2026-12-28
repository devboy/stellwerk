/**
 * How two fingers moved since the last time: how much further apart they are, and where their middle went, in pixels, to
 * `x`, `y` in the window.
 */
export type PinchStep = { spread: number; dx: number; dy: number; x: number; y: number };

type Finger = Pick<PointerEvent, 'type' | 'pointerType' | 'pointerId' | 'isPrimary' | 'clientX' | 'clientY'>;

export type PinchWorld = {
  /** A second finger came down: whatever the first one had begun is off. */
  began(firstPointerId: number): void;
  moved(step: PinchStep): void;
};

/** Watches the fingers on the picture for two of them at once. */
export function createPinch(world: PinchWorld) {
  const fingers = new Map<number, { x: number; y: number }>();
  /** From the second finger down until the last one is up, so that the one left behind doesn't begin anything. */
  let pinching = false;

  const span = () => {
    const [a, b] = [...fingers.values()] as [{ x: number; y: number }, { x: number; y: number }];
    return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, apart: Math.hypot(a.x - b.x, a.y - b.y) };
  };

  return {
    /** Whether two fingers have the picture. */
    active: () => pinching,
    /** To be told every pointer event first. Returns whether it belongs to a pinch, so that nothing else is to see it. */
    take({ type, pointerType, pointerId, isPrimary, clientX: x, clientY: y }: Finger): boolean {
      if (pointerType !== 'touch') return false;
      if (type === 'pointerdown') {
        // The first finger of all: whatever is still remembered was lifted unheard.
        if (isPrimary) {
          fingers.clear();
          pinching = false;
        }
        const [first] = fingers.keys();
        fingers.set(pointerId, { x, y });
        if (fingers.size === 2 && !pinching) {
          pinching = true;
          world.began(first!);
        }
        return pinching;
      }
      if (!fingers.has(pointerId)) return false;
      const belongs = pinching;
      if (type !== 'pointermove') {
        fingers.delete(pointerId);
        if (!fingers.size) pinching = false;
        return belongs;
      }
      const before = fingers.size >= 2 ? span() : null;
      fingers.set(pointerId, { x, y });
      if (before) {
        const now = span();
        if (before.apart && now.apart)
          world.moved({
            spread: now.apart / before.apart,
            dx: now.x - before.x,
            dy: now.y - before.y,
            x: now.x,
            y: now.y,
          });
      }
      return belongs;
    },
  };
}
