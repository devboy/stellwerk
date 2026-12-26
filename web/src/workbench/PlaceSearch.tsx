import { useEffect } from 'react';
import { Search, type Result } from '../design';
import type { Project } from '../generated/contracts';
import { describeDrop } from '../model/dropDescription';
import { planDrop, type Aim } from '../model/moduleInHand';
import { readPlace } from '../model/placeText';
import { indexProject } from '../model/projectIndex';
import type { WorkbenchInside } from './coreActions';
import { searchPlace } from '../views/searchPlace';

type Row = Result & { aim: Extract<Aim, { on: 'row' }> };

/** Asks for an exact place for the modules in the hand. They show it at once; putting them down is still a step of its own. */
export function PlaceSearch({
  workbench,
  shown,
}: {
  workbench: WorkbenchInside;
  /** The project with the hand in it. */ shown: Project;
}) {
  const { hand, openSheet, aimAt } = workbench,
    carried = hand.kind === 'modules' ? hand.modules : null;
  useEffect(() => {
    if (!carried) openSheet(null);
  }, [carried]);
  if (!carried || hand.kind !== 'modules') return null;
  const { placements, rows } = indexProject(shown),
    here = placements.get(carried.leader);
  const find = (query: string): Row[] => {
    const place = readPlace(query, shown.case.rows, hand.drop.aim.on === 'row' ? hand.drop.aim.rowId : here?.rowId);
    if (!place) return [];
    const aim = { on: 'row' as const, ...place },
      drop = describeDrop(shown, carried, planDrop(shown, carried, aim));
    return [
      {
        key: `${aim.rowId}:${aim.xHp}`,
        title: `${rows.get(aim.rowId)!.label}, HP ${aim.xHp}`,
        detail: drop.detail,
        icon: 'module',
        aim,
      },
    ];
  };
  const aim = ({ aim: { rowId, xHp } }: Row) => aimAt(rowId, xHp);
  return (
    <div
      className="search-place"
      style={searchPlace}
      data-testid="place-search"
      onPointerDown={event => {
        if (event.target === event.currentTarget) openSheet(null);
      }}
    >
      <div className="search-column" data-covers="left">
        <Search
          label="Move to"
          placeholder="Top 1, HP 12"
          find={find}
          onClose={() => openSheet(null)}
          nothing={query => (
            <p className="nothing-found">
              {query ? 'No such place in this case.' : 'Type a row and its HP, or only the HP.'}
            </p>
          )}
          onFound={([first]) => {
            if (first) aim(first);
          }}
          onPick={row => {
            aim(row);
            openSheet(null);
          }}
        />
      </div>
    </div>
  );
}
