/** What someone who can't see the desk is told about it, or null while the rack's own words hold. */
type Said = {
  held: { name: string; why: string | null } | null;
  cableFrom: string | null;
  /** The chosen jack, or with `pin` the chosen pin. */
  jack: { name: string; direction: string; pin?: boolean } | null;
  thing: string | null;
  cable: { from: string; to: string } | null;
  plugs: boolean;
};

export function spokenDesk({ held, cableFrom, jack, thing, cable, plugs }: Said): string | null {
  if (held) return `${held.name} in hand. ${held.why ?? 'Enter puts it down'}.`;
  if (jack) {
    const way = jack.direction === 'out' ? 'output' : jack.direction === 'in' ? 'input' : 'input or output';
    return `${jack.pin ? 'Pin' : 'Jack'} ${jack.name}, ${way}.${plugs ? ' Enter plugs in.' : ''}`;
  }
  if (cableFrom) return `Cable from ${cableFrom} in hand.`;
  if (cable) return `Cable from ${cable.from} to ${cable.to} selected.`;
  return thing && `${thing}, selected.`;
}
