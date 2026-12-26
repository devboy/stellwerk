import { useMemo } from 'react';
import type { Project } from '../../generated/contracts';
import { ListRow, Swatch } from '../../design';
import { counted } from '../../model/counted.ts';
import type { ModuleChange, RackComparison } from '../model/compareRacks';
import type { Side } from '../model/comparisonPicture';
import { createPlaces } from '../model/places';
import { Rows } from './parts';

const MODULE_WORDS: Record<ModuleChange['kind'], string> = {
  added: 'New',
  removed: 'Taken out',
  moved: 'Moved',
  turned: 'Turned',
  refaced: 'New panel',
};
const CABLE_WORDS = {
  added: 'New',
  removed: 'Taken out',
  moved: 'Goes elsewhere',
  recoloured: 'Other colour',
} as const;

export function Differences({
  before,
  after,
  comparison,
  goTo,
  point,
}: {
  before: Project;
  after: Project;
  comparison: RackComparison;
  goTo(instanceIds: readonly string[], side: Side): void;
  point(cableId: string | null): void;
}) {
  const was = useMemo(() => createPlaces(before), [before]),
    is = useMemo(() => createPlaces(after), [after]);
  const { modules, cables, controls, enclosure } = comparison;
  const way = ({ kind, instanceId, from, to }: ModuleChange) =>
    kind === 'turned' || kind === 'refaced'
      ? is.of(instanceId)
      : [from ? was.at(from) : kind === 'removed' ? was.of(instanceId) : null, to ? is.at(to) : is.of(instanceId)]
          .filter(Boolean)
          .join(' → ');
  return (
    <Rows label="Differences">
      {modules.length > 0 && (
        <section>
          <h3 className="k-heading">{counted(modules.length, 'module')}</h3>
          {modules.map(change => (
            <ListRow
              key={change.instanceId}
              title={change.name}
              detail={way(change)}
              fact={MODULE_WORDS[change.kind]}
              onClick={() => goTo([change.instanceId], change.to ? 'after' : 'before')}
            />
          ))}
        </section>
      )}
      {cables.length > 0 && (
        <section>
          <h3 className="k-heading">{counted(cables.length, 'cable')}</h3>
          {cables.map(({ kind, id, name, before: old, after: now }) => (
            <ListRow
              key={`${kind}:${id}`}
              title={name}
              fact={CABLE_WORDS[kind]}
              picture={<Swatch color={(now ?? old)!.color ?? ''} name="" />}
              onPoint={pointed => point(pointed ? (now ? id : `removed:${id}`) : null)}
              onClick={() => {
                const { from, to } = (now ?? old)!;
                goTo([from.instanceId, to.instanceId], now ? 'after' : 'before');
              }}
            />
          ))}
        </section>
      )}
      {controls.length > 0 && (
        <section>
          <h3 className="k-heading">{counted(controls.length, 'control')}</h3>
          {controls.map(control => (
            <ListRow
              key={`${control.instanceId}.${control.controlId}`}
              title={`${control.module} ${control.label}`}
              detail={`${control.before} → ${control.after}`}
              onClick={() => goTo([control.instanceId], 'after')}
            />
          ))}
        </section>
      )}
      {enclosure.length > 0 && (
        <section>
          <h3 className="k-heading">The case</h3>
          {enclosure.map(({ name, before: old, after: now }) => (
            <ListRow
              key={name}
              title={name}
              detail={`${old ?? 'not there'} → ${now ?? 'not there'}`}
              onClick={() => goTo([], now ? 'after' : 'before')}
            />
          ))}
        </section>
      )}
    </Rows>
  );
}
