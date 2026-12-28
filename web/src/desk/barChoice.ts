/** A thing as the bar at the top knows it: a rack with the document it is, or a device. */
export type NamedThing = { id: string; kind: 'rack' | 'gear' };

/**
 * What choosing a thing by its name in the bar does: a rack comes to hand, a device is chosen, and the camera goes to
 * that very thing, also when it is at hand already.
 */
export const barChoice = ({ id, kind }: NamedThing, atHand: string | null) => ({
  /** Whether another rack has to be opened first. */
  opens: kind === 'rack' && id !== atHand,
  chooses: kind === 'gear',
  camera: { to: 'thing', thing: id } as const,
});
