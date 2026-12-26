import type { RackDepth } from '../model/rackDepth';
import { NameList } from './NameList';
import { counted } from '../../model/counted.ts';

/** Which modules in the rack are deeper than the case is known to take. */
export function DepthFacts({
  depth: { limitMm, aboveSupplyMm, shallower, tooDeep, notAboveSupply, unknown },
}: {
  depth: RackDepth;
}) {
  const room = [
    limitMm && `at least ${limitMm} mm behind the panels`,
    ...shallower.map(({ part, limitMm }) => `${limitMm} mm in the ${part.toLowerCase()} part`),
    aboveSupplyMm && `${aboveSupplyMm} mm above a supply wherever those sit`,
  ]
    .filter(Boolean)
    .join(', ');
  const open = [
    notAboveSupply.length && `${counted(notAboveSupply.length, 'module')} must stay clear of the supplies`,
    unknown.length &&
      `${counted(unknown.length, 'module')} in the rack ${unknown.length === 1 ? 'has' : 'have'} no depth yet`,
  ]
    .filter(Boolean)
    .join(' and ');
  const said = room
    ? `${room[0]!.toUpperCase()}${room.slice(1)}`
    : 'How deep a module may be is not entered in Case settings';
  return (
    <section className="planning-depth" data-testid="planning-depth">
      <h3 className="k-heading">Depth</h3>
      <div className="planning-notes">
        <p>
          {said}
          {open && `: ${open}`}.
        </p>
        <ul>
          {tooDeep.map(({ name, place, depthMm, limitMm }) => (
            <li key={`${name} ${place}`}>
              Over {limitMm} mm: {name} at {place}, {depthMm} mm
            </li>
          ))}
          {notAboveSupply.length > 0 && (
            <li>
              Over {aboveSupplyMm} mm: <NameList names={notAboveSupply} />
            </li>
          )}
          {unknown.length > 0 && (
            <li>
              No depth: <NameList names={unknown} />
            </li>
          )}
        </ul>
      </div>
    </section>
  );
}
