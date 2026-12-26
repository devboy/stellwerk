import { useEffect, useState, type KeyboardEvent } from 'react';
import { IconButton } from '../design';
import './size-controls.css';

/** A size in a unit: typed, where it counts when the field is left or Enter is pressed, or one of the usual ones. */
export function SizeField({
  name,
  unit,
  value,
  common,
  onValue,
}: {
  name: string;
  unit: string;
  value: number;
  common: readonly number[];
  onValue(value: number): void;
}) {
  const [typed, setTyped] = useState(String(value));
  useEffect(() => setTyped(String(value)), [value]);
  const take = () => {
    const wanted = Math.round(Number(typed));
    if (typed.trim() && Number.isFinite(wanted)) onValue(wanted);
    setTyped(String(value));
  };
  // Not a form of its own, so that it can stand inside one.
  const enter = (event: KeyboardEvent) => {
    if (event.key !== 'Enter') return;
    event.preventDefault();
    take();
  };
  return (
    <div className="size-control" role="group" aria-label={name}>
      <label className="size-control__field">
        <input
          type="text"
          inputMode="numeric"
          aria-label={`${name} in ${unit}`}
          value={typed}
          maxLength={3}
          onChange={event => setTyped(event.target.value)}
          onKeyDown={enter}
          onBlur={take}
        />
        <span aria-hidden="true">{unit}</span>
      </label>
      {common.map(option => (
        <button
          key={option}
          type="button"
          className="size-control__common"
          aria-pressed={value === option}
          aria-label={`${option} ${unit}`}
          onClick={() => onValue(option)}
        >
          {option}
        </button>
      ))}
    </div>
  );
}

/** A number that goes up and down in steps. */
export function Stepper({
  name,
  what,
  value,
  range,
  step,
  shown,
  onValue,
}: {
  name: string;
  /** What one step is, as its buttons name it. */ what: string;
  value: number;
  range: { min: number; max: number };
  step: number;
  shown: string;
  onValue(value: number): void;
}) {
  return (
    <div className="size-control" role="group" aria-label={name}>
      <span>{name}</span>
      <IconButton
        icon="minus"
        label={`One ${what} less`}
        side="above"
        disabled={value <= range.min}
        onClick={() => onValue(Math.max(range.min, value - step))}
      />
      <output aria-label={name === 'Rows' ? 'Number of rows' : name}>{shown}</output>
      <IconButton
        icon="plus"
        label={`One ${what} more`}
        side="above"
        disabled={value >= range.max}
        onClick={() => onValue(Math.min(range.max, value + step))}
      />
    </div>
  );
}

/** How many rows a case has, as the stepper shows it: two halves name each. */
export const rowsShown = ({ rows, angle }: { rows: number; angle?: number }) =>
  angle === undefined ? String(rows) : `${rows} + ${rows}`;
