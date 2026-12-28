import { useMemo, useState } from 'react';
import { ListRow, Sheet } from '../../design';
import { makersWord } from '../../model/caseChange';
import { drawOf } from '../../model/power';
import { indexProject } from '../../model/projectIndex';
import { oneModule } from '../../model/selection';
import type { Action, Workbench } from '../../workbench/api';
import type { RackMark } from '../../model/marks';
import { rackDepth } from '../model/rackDepth';
import { rackFacts, type WaitingModule } from '../model/rackFacts';
import { rackPower } from '../model/rackPower';
import { DepthFacts } from './DepthFacts';
import { Rows } from './parts';
import { PowerFacts } from './PowerFacts';
import { useScenery } from './useScenery';
import { rackCablesWords } from '../../model/cableCount';
import { counted } from '../../model/counted.ts';

const FACTS = 'planning.facts';

/** How full the rack is, what it draws, how deep it goes, and what is still waiting for a place. The rack shows where the chosen module would fit. */
export function useFactsSheet(workbench: Workbench) {
  const { rack, openSheet, select, camera } = workbench,
    project = rack?.project,
    isOpen = !!rack && workbench.sheet === FACTS;
  const facts = useMemo(
    () =>
      isOpen && project
        ? { ...rackFacts(project), power: rackPower(project), depth: rackDepth(project), index: indexProject(project) }
        : null,
    [isOpen, project],
  );
  const [here, setHere] = useState<string | null>(null),
    chosen = facts && [...facts.planned, ...facts.onDesk].find(({ instanceId }) => instanceId === here);
  const shown = useMemo(
    () =>
      project && chosen?.fitsInto.length
        ? {
            project,
            name: '',
            marks: chosen.fitsInto.map(({ rowId, xHp }): RackMark => ({
              kind: 'added',
              rowId,
              xHp,
              hp: chosen.hp,
              label: chosen.name,
            })),
          }
        : null,
    [project, chosen],
  );
  useScenery(workbench, isOpen, { shown, light: null });
  if (!rack) return { actions: [], sheet: null };
  const actions: Action[] = [
    {
      id: 'planning.facts',
      title: 'Space, power and what fits',
      words: 'free space hp room planned desk inventory rows power current supply depth milliamps',
      group: 'Plan',
      keys: ['w'],
      run: () => openSheet(FACTS),
    },
  ];
  if (!facts) return { actions, sheet: null };
  const row = ({ instanceId, name, hp, place, fitsInto }: WaitingModule) => (
    <ListRow
      key={instanceId}
      onPoint={pointed => {
        if (pointed) setHere(instanceId);
      }}
      title={name}
      fact={`${hp} HP`}
      detail={
        fitsInto.length
          ? `Fits at ${fitsInto
              .slice(0, 2)
              .map(({ text }) => text)
              .join(' or ')}${fitsInto.length > 2 ? ` and ${counted(fitsInto.length - 2, 'more place')}` : ''}`
          : place.startsWith('on') || place.startsWith('not')
            ? 'No free place is wide enough'
            : place
      }
      onClick={() => {
        openSheet(null);
        select(oneModule(instanceId));
        camera({ to: 'modules', instanceIds: [instanceId] });
      }}
    />
  );
  const drawn = ({ instanceId, name }: WaitingModule) => ({
      name,
      draw: drawOf(facts.index.definitionOf(instanceId)!),
    }),
    added = chosen ? drawn(chosen) : null;
  return {
    actions,
    sheet: (
      <Sheet
        size="beside"
        title="Space and power"
        detail={`${facts.freeHp} of ${facts.capacityHp} HP are free. ${counted(facts.installed, 'module')} installed, ${rackCablesWords(facts.cables)}.`}
        onClose={() => openSheet(null)}
      >
        <div data-testid="planning-facts">
          <ul className="planning-space">
            {facts.rows.map(({ rowId, name, usedHp, freeHp, capacityHp, widestGapHp }) => (
              <li key={rowId}>
                <span>{name}</span>
                <meter min={0} max={capacityHp} value={usedHp} aria-label={`${usedHp} of ${capacityHp} HP used`} />
                <small>
                  {freeHp
                    ? `${freeHp} HP free${widestGapHp < freeHp ? `, at most ${widestGapHp} in one place` : ''}`
                    : 'Full'}
                </small>
              </li>
            ))}
          </ul>
          <PowerFacts
            power={facts.power}
            supplies={makersWord(rack.project.case)?.build?.powerSupplyCount ?? 0}
            chosen={added}
            waiting={[...facts.planned, ...facts.onDesk].map(drawn)}
          />
          <DepthFacts depth={facts.depth} />
          <Rows label="Waiting modules">
            {facts.planned.length > 0 && (
              <section>
                <h3 className="k-heading">Planned, not owned yet</h3>
                {facts.planned.map(row)}
              </section>
            )}
            {facts.onDesk.length > 0 && (
              <section>
                <h3 className="k-heading">On the desk</h3>
                {facts.onDesk.map(row)}
              </section>
            )}
          </Rows>
          {facts.equipment.length > 0 && (
            <section>
              <h3 className="k-heading">The case</h3>
              {facts.equipment.map(line => (
                <p key={line}>{line}</p>
              ))}
            </section>
          )}
        </div>
      </Sheet>
    ),
  };
}
