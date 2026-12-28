import { Keys, Sheet } from '../design';
import type { Action, ActionGroup } from './api';
import { keyNames } from './keys';

const GROUPS: readonly ActionGroup[] = ['Cables', 'Modules', 'Look around', 'Find', 'Plan', 'Share', 'Studio'];
/** What the pointer does; some of it only with modules, which there are with a rack alone. */
const withPointer = (rack: boolean): (readonly [gesture: string, does: string])[] => [
  [`Pinch, ${keyNames('mod')[0]}-scroll`, 'Zoom towards the pointer'],
  ['Click', 'Select; take a cable from the holder; put down what is in the hand'],
  ['Double-click', `Look closely${rack ? ' at a module' : ''}, and back; so does a click beside it`],
  ['Drag', 'Move the view'],
  ['Right-drag, Space-drag', 'Shift the view'],
  ...(rack ? [['Shift-click, Shift-drag', 'Select several modules'] as const] : []),
  ['Shift-click a jack', 'Plug in and keep the next cable in hand'],
];

type Props = { actions: readonly Action[]; rack: boolean; onClose(): void };

/** All keys, from the same list that makes them work. */
export function KeySheet({ actions, rack, onClose }: Props) {
  const known = new Set<string>();
  // One key may do two related things, depending on the hand. Each is listed once per wording.
  const rows = actions.filter(({ keys, title }) => keys?.length && !known.has(title) && known.add(title));
  const colours = rows.filter(({ id }) => id.startsWith('cable.color.'));
  return (
    <Sheet title="Keys" detail="Hold ? to see them on the screen" size="whole" onClose={onClose}>
      <div className="key-sheet">
        <section>
          <h3 className="k-heading">Pointer</h3>
          {withPointer(rack).map(([gesture, does]) => (
            <p key={gesture}>
              <span>{does}</span>
              <em>{gesture}</em>
            </p>
          ))}
        </section>
        {GROUPS.map(group => {
          const own = rows.filter(
            action => action.group === group && (!colours.includes(action) || action === colours[0]),
          );
          return (
            own.length > 0 && (
              <section key={group}>
                <h3 className="k-heading">{group}</h3>
                {own.map(action => (
                  <p key={action.id}>
                    <span>{action === colours[0] ? 'Colour of the cable' : action.title}</span>
                    {action === colours[0] ? (
                      <span className="key-range">
                        <Keys names={['1']} /> to <Keys names={[String(colours.length)]} />
                      </span>
                    ) : (
                      <Keys names={keyNames(action.keys![0]!)} />
                    )}
                  </p>
                ))}
              </section>
            )
          );
        })}
      </div>
    </Sheet>
  );
}
