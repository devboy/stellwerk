import { createEased } from './motion.ts';

/** How high a thing is carried. */
export const LIFT_MM = 14;

/** The thing in hand is a little up in the air; one put down sinks softly back onto the desk. */
export function createLift() {
  const up = new Map<string, ReturnType<typeof createEased>>();
  return {
    carry(thing: string | null, moves: boolean) {
      if (thing && !up.has(thing)) up.set(thing, createEased(55, 0.05));
      for (const [id, lift] of up) lift.aim(id === thing ? LIFT_MM : 0, moves);
    },
    /** How far above the desk this thing is just now. */
    of: (thing: string) => up.get(thing)?.value ?? 0,
    /** True while anything is on its way. */
    step(ms: number) {
      let moving = false;
      for (const [id, lift] of up) {
        lift.step(ms);
        if (!lift.there) moving = true;
        else if (!lift.value) up.delete(id);
      }
      return moving;
    },
  };
}
