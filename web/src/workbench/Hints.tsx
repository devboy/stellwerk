import { NOTHING_PATCHED } from '../model/patched';
import { useMemo, type CSSProperties, type ReactNode } from 'react';
import { HintLine, Swatch } from '../design';
import { describeDrop } from '../model/dropDescription';
import { fittingPlaces } from '../model/moduleInHand';
import { isOffered } from '../model/offeredRows';
import type { Placement, Project } from '../generated/contracts';
import { heldCable, leadInHand } from '../model/cableInHand';
import { createNames } from '../model/names';
import { colorKey, colorName, PALETTE, rimStyle } from '../model/cableColor';
import type { Action, ActionGroup } from './api';
import type { WorkbenchInside } from './coreActions';
import { hintsOf, keyNames } from './keys';
import { roomFor, type Room } from './noRoom';
import type { DeskControl } from '../desk/useDesk';
import { Refusal, refusalAt } from './CableInHandRefusal';
import { usePointedModule } from './usePointedModule';
import './workbench.css';

/** With something in the hand, only what can be done with it is offered. */
const HANDLING: ReadonlySet<ActionGroup> = new Set(['Cables', 'Modules', 'Studio']);

/** The cable in the hand and what a click here would do. */
function CableInHandLead({
  workbench: { hand, rack, color },
  elsewhere,
}: {
  workbench: WorkbenchInside;
  /** Where the cable comes from, if that is not a jack of this rack. */ elsewhere: string | null;
}) {
  if (hand.kind !== 'cable') return null;
  const project = rack?.project ?? NOTHING_PATCHED,
    held = heldCable(project, hand.cable),
    names = createNames(project),
    from = elsewhere ?? (held?.plugged && names.place(held.plugged)),
    lead = leadInHand(project, hand.cable),
    place = lead === 'clip' ? 'pin' : 'jack';
  return (
    <span className="in-hand">
      <Swatch color={held?.color ?? ''} name="" />
      <strong>{from ? `From ${from}` : lead === 'clip' ? 'Clip lead' : 'Cable'}</strong>
      <span>{from ? `Click the other ${place}` : `Click a ${place}`}</span>
      <span className="hand-colours" role="group" aria-label="Colour">
        {PALETTE.map((item, index) => (
          <button
            key={item}
            type="button"
            aria-label={`Colour ${index + 1}, ${colorName(item)}`}
            aria-pressed={item === held?.color}
            onClick={() => color(item)}
            style={{ '--colour': item, ...rimStyle(item) } as CSSProperties}
          >
            <i />
            <span>{colorKey(index)}</span>
          </button>
        ))}
      </span>
    </span>
  );
}

/** No place in the whole case takes what is in the hand, so it is said once, with the ways out. */
function NoRoomLead({
  workbench: { aim, putDown, widenCase },
  what,
  widerHp,
}: {
  workbench: WorkbenchInside;
  what: string;
  widerHp: number | null;
}) {
  return (
    <span className="in-hand" data-tone="blocked">
      <strong>No free place for {what}</strong>
      <button
        type="button"
        className="in-hand__way"
        onClick={() => {
          aim({ on: 'desk' });
          putDown();
        }}
      >
        Put on the desk
      </button>
      {widerHp !== null && (
        <button type="button" className="in-hand__way" onClick={() => widenCase(widerHp)}>
          Make the case wider
        </button>
      )}
    </span>
  );
}

/** No row takes the 1U module in the hand yet: the places are open in the case, and one click takes the first. */
function AddRowWay({ workbench: { aim, putDown }, place }: { workbench: WorkbenchInside; place: Placement }) {
  return (
    <button
      type="button"
      className="in-hand__way"
      onClick={() => {
        aim({ on: 'row', rowId: place.rowId, xHp: place.xHp });
        putDown();
      }}
    >
      Add a 1U row
    </button>
  );
}

/** What only leads somewhere while the case has room. */
const NEEDS_ROOM: ReadonlySet<string> = new Set(['module.put-down', 'module.next-fit']);

export function Hints({
  workbench,
  actions,
  shown,
  guide,
  desk,
}: {
  workbench: WorkbenchInside;
  actions: readonly Action[];
  /** The rack with the hand in it, if one is in view. */
  shown: Project | undefined;
  /** Shows a newcomer around while the hand is empty. */
  guide: ReactNode;
  desk: Pick<DeskControl, 'held' | 'cableFrom'>;
}) {
  const { hand } = workbench,
    carried = hand.kind === 'modules' ? hand.modules : null;
  // Modules are only carried over a rack, so there is one wherever some are.
  const room = useMemo((): Room | null => carried && roomFor(shown!, carried), [shown, carried]);
  const stuck = room?.room === false ? room : null;
  const pointed = usePointedModule(workbench),
    refusal = hand.kind === 'cable' && shown ? refusalAt(shown, pointed) : null;
  const drop = hand.kind === 'modules' && !stuck ? describeDrop(shown!, hand.modules, hand.drop) : null;
  const offeredPlace = useMemo(
    () =>
      carried && shown!.case.rows.some(row => isOffered(row.id))
        ? fittingPlaces(shown!, carried).find(place => isOffered(place.rowId))
        : undefined,
    [shown, carried],
  );
  const lead = desk.held ? (
    <span className="in-hand" data-tone={desk.held.why ? 'blocked' : undefined}>
      <strong>{desk.held.name} in the hand</strong>
      <span>{desk.held.why ?? 'Click puts it down'}</span>
    </span>
  ) : stuck ? (
    <NoRoomLead
      workbench={workbench}
      what={carried!.ids.length > 1 ? `${carried!.ids.length} modules` : createNames(shown!).module(carried!.leader)}
      widerHp={stuck.widerHp}
    />
  ) : drop ? (
    <span className="in-hand" data-tone={drop.tone}>
      <strong>{drop.title}</strong>
      {drop.detail && <span>{drop.detail}</span>}
      {offeredPlace && <AddRowWay workbench={workbench} place={offeredPlace} />}
    </span>
  ) : refusal ? (
    <Refusal why={refusal} />
  ) : hand.kind === 'cable' ? (
    <CableInHandLead workbench={workbench} elsewhere={desk.cableFrom} />
  ) : (
    guide || undefined
  );
  const offered =
    hand.kind === 'empty'
      ? actions
      : actions.filter(({ id, group }) => HANDLING.has(group) && !(stuck && NEEDS_ROOM.has(id)));
  return (
    <section
      className="hint-place"
      data-covers="bottom"
      data-home
      aria-label="Actions"
      data-testid="hints"
      onMouseDown={event => event.preventDefault()}
    >
      <HintLine
        lead={lead}
        hints={hintsOf(offered, workbench.selection.kind).map(({ id, keys, hint, run }) => ({
          id,
          label: hint!.label,
          keys: keys?.[0] ? keyNames(keys[0]) : undefined,
          run,
        }))}
      />
    </section>
  );
}
