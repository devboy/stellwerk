import { StillLine } from '../../design';
import type { Rails } from '../../generated/contracts';
import { sumWords, wholeMa, type Rail } from '../../model/power';
import type { RackPower } from '../model/rackPower';
import { NameList } from './NameList';
import { counted } from '../../model/counted.ts';

const HINT = { over: ' · over the supply', near: ' · nearly full', fine: '' } as const;

/** What the modules on the desk and the planned ones would add, in one sentence. */
function Waiting({ power: { onDesk, planned, waiting, rails } }: { power: RackPower }) {
  if (!waiting.count) return null;
  const who = onDesk.count
    ? `${counted(onDesk.count, 'module')} on the desk${planned.count ? ` and ${planned.count} planned` : ''}`
    : counted(planned.count, 'planned module');
  const known = rails.some(({ rail }) => waiting.rails[rail].known);
  const sums = rails.flatMap(({ rail, name }) =>
    waiting.rails[rail].ma ? [`${sumWords(waiting.rails[rail])} at ${name}`] : [],
  );
  return (
    <p>
      {who}
      {known ? ` would add ${sums.join(' and ') || 'nothing that is known'}` : ''}
      {waiting.missing.length > 0 && (
        <>
          {known ? '; no value yet for ' : ', with no value yet: '}
          <NameList names={waiting.missing} />
        </>
      )}
      .
    </p>
  );
}

type Added = { name: string; draw: Rails };

/** What the rack takes from each rail, how much of the supply that is, and what nobody knows yet. */
export function PowerFacts({
  power,
  supplies,
  chosen,
  waiting,
}: {
  power: RackPower;
  supplies: number;
  /** The waiting module in view. */ chosen: Added | null;
  /** All that can come into view. */ waiting: readonly Added[];
}) {
  const { inRack, rails } = power,
    supplied = rails.some(({ supplyMa }) => supplyMa !== undefined);
  const added = (rail: Rail, module: Added | null) => {
    const ma = module?.draw[rail];
    return module && ma !== 0 ? ` · ${module.name} ${ma === undefined ? 'unknown' : `+${wholeMa(ma)}`}` : '';
  };
  return (
    <section className="planning-power" data-testid="planning-power">
      <h3 className="k-heading">Power</h3>
      <ul className="planning-space">
        {rails
          .filter(({ sum, supplyMa }) => supplyMa !== undefined || sum.ma > 0)
          .map(({ rail, name, sum, supplyMa, load }) => {
            const taken =
              (supplyMa === undefined
                ? sumWords(sum)
                : `${sumWords(sum).replace(/ mA$/, '')} of ${supplyMa} mA${sum.known && supplyMa ? `, ${Math.floor((sum.ma / supplyMa) * 100)} %` : ''}`) +
              (load ? HINT[load] : '');
            return (
              <li key={rail} data-load={load}>
                <span>{name}</span>
                <StillLine
                  as="small"
                  now={taken + added(rail, chosen)}
                  every={[taken, ...waiting.map(module => taken + added(rail, module))]}
                />
                {supplyMa !== undefined && (
                  <meter
                    min={0}
                    max={supplyMa || 1}
                    value={Math.min(sum.ma, supplyMa || 1)}
                    aria-label={`${wholeMa(sum.ma)} of ${supplyMa} mA used on ${name}`}
                  />
                )}
              </li>
            );
          })}
      </ul>
      <div className="planning-notes">
        {inRack.missing.length > 0 && (
          <p data-testid="power-missing">
            {counted(inRack.missing.length, 'module')} in the rack {inRack.missing.length === 1 ? 'has' : 'have'} no
            value yet: <NameList names={inRack.missing} />.
          </p>
        )}
        {!supplied && <p>What the supplies give is not entered in Case settings.</p>}
        {supplied && supplies > 1 && (
          <p>These are sums for the whole case. How they split over its {supplies} supplies is not known.</p>
        )}
        <Waiting power={power} />
      </div>
    </section>
  );
}
