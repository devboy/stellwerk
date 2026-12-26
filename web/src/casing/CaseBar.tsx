import { useEffect, useState, type FormEvent } from 'react';
import { Button, Choice, IconButton, Keys } from '../design';
import { keyNames } from '../workbench/keys';
import { TRAVEL_CASE } from '../model/libraryCases';
import { TRAVEL_LIMITS } from '../generated/contracts.ts';
import { COMMON_HP, type TravelSize } from '../model/travelCase';
import './casing.css';

type Props = {
  /** The names to choose from: the library's cases, and the rack's own where the library has none like it. */
  cases: readonly string[];
  chosen: string;
  /** Missing for a case that has its real size. */
  size: TravelSize | undefined;
  /** The travel case this one would become. */
  like: TravelSize;
  /** What the change costs, such as "3 modules to the desk". */
  cost: string;
  onCase(name: string): void;
  onSize(size: Partial<TravelSize>): void;
  onDone(): void;
  onBack(): void;
};

/** A width that can be typed; it counts when the field is left or Enter is pressed. */
function WidthField({ hp, onHp }: { hp: number; onHp(hp: number): void }) {
  const [typed, setTyped] = useState(String(hp));
  useEffect(() => setTyped(String(hp)), [hp]);
  const take = (event?: FormEvent) => {
    event?.preventDefault();
    const wanted = Math.round(Number(typed));
    if (typed.trim() && Number.isFinite(wanted)) onHp(wanted);
    setTyped(String(hp));
  };
  return (
    <form className="case-bar__width" onSubmit={take}>
      <input
        type="text"
        inputMode="numeric"
        aria-label="Width in HP"
        value={typed}
        maxLength={3}
        onChange={event => setTyped(event.target.value)}
        onBlur={() => take()}
      />
      <span aria-hidden="true">HP</span>
    </form>
  );
}

/** Everything about the case that can be chosen, in the place of the hint line. */
export function CaseBar({ cases, chosen, size, like, cost, onCase, onSize, onDone, onBack }: Props) {
  return (
    <div className="case-bar-place" data-covers="bottom">
      <div className="case-bar k-bar k-ui" role="toolbar" aria-label="Case">
        <Choice
          label="Case"
          value={chosen}
          options={cases.map(name => ({ value: name, label: name }))}
          onChange={onCase}
        />
        {size ? (
          <>
            <div className="case-bar__group" role="group" aria-label="Width">
              <WidthField hp={size.hp} onHp={hp => onSize({ hp })} />
              {COMMON_HP.map(hp => (
                <button
                  key={hp}
                  type="button"
                  className="case-bar__common"
                  aria-pressed={size.hp === hp}
                  aria-label={`${hp} HP`}
                  onClick={() => onSize({ hp })}
                >
                  {hp}
                </button>
              ))}
            </div>
            <div className="case-bar__group" role="group" aria-label="Rows">
              <span>Rows</span>
              <IconButton
                icon="minus"
                label="One row less"
                side="above"
                disabled={size.rows <= TRAVEL_LIMITS.rows.min}
                onClick={() => onSize({ rows: size.rows - 1 })}
              />
              <output aria-label="Number of rows">{size.rows}</output>
              <IconButton
                icon="plus"
                label="One row more"
                side="above"
                disabled={size.rows >= TRAVEL_LIMITS.rows.max}
                onClick={() => onSize({ rows: size.rows + 1 })}
              />
            </div>
            <Choice
              label="Base"
              value={size.base ? 'with' : 'none'}
              options={[
                { value: 'none', label: 'No base' },
                { value: 'with', label: 'With base' },
              ]}
              onChange={base => onSize({ base: base === 'with' })}
            />
          </>
        ) : (
          <div className="case-bar__group">
            <span>This is its real size.</span>
            <Button onClick={() => onCase(TRAVEL_CASE.name)}>
              {TRAVEL_CASE.name}, {like.hp} HP
            </Button>
          </div>
        )}
        {cost && <output className="case-bar__cost">{cost}</output>}
        <span className="case-bar__end">
          <button type="button" className="k-button k-button--plain" onClick={onBack}>
            <span>Back</span>
            <Keys names={['Esc']} />
          </button>
          <Button look="main" keys={keyNames('enter')} onClick={onDone}>
            Done
          </Button>
        </span>
      </div>
    </div>
  );
}
