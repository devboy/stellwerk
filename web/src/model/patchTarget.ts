import type { Endpoint } from '../generated/contracts.ts';
import type { CableSide } from './cableInHand.ts';

export type PlugTarget = { on: 'plug'; cableId: string; side: CableSide; endpoint: Endpoint };
export type CableTarget = { on: 'cable'; cableId: string };

/** Everything near the pointer. `exact` says that the pointer is on the thing itself, not just close to it. */
export type PatchCandidates<Site, Panel> = {
  jack?: { target: Site; exact: boolean } | null;
  plug?: { target: PlugTarget; exact: boolean } | null;
  cable?: { target: CableTarget; exact: boolean } | null;
  control?: { target: Site; exact: boolean } | null;
  panel: Panel;
};

/**
 * What a click in Patch takes: a jack before a plug before a cable before the module behind them. With an empty hand a
 * cable drawn across a jack is what is seen there, so it goes before that jack; a cable in the hand wants the jack. A
 * cable is thin, so it is also taken from close by, but never from a jack or a knob that the pointer is on. While cables
 * are being collected, any plug or cable that is near comes before everything else.
 */
export function choosePatchTarget<Site, Panel>(
  { jack, plug, cable, control, panel }: PatchCandidates<Site, Panel>,
  { collecting = false, holding = false } = {},
): Site | PlugTarget | CableTarget | Panel {
  if (collecting && (plug || cable)) return (plug ?? cable)!.target;
  // A plug that is hit itself covers the jacks behind it.
  if (plug?.exact) return plug.target;
  if (jack?.exact) return cable?.exact && !holding ? cable.target : jack.target;
  if (plug) return plug.target;
  if (cable?.exact) return cable.target;
  if (control?.exact) return control.target;
  if (jack) return jack.target;
  return (cable ?? control)?.target ?? panel;
}
