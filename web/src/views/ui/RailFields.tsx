import type { Rails } from '../../generated/contracts';
import { RAILS, withRail } from '../../model/power';
import { NumberField } from './NumberField';

/** One field for each rail, in mA. An empty field means unknown. */
export function RailFields({
  value,
  disabled,
  onChange,
}: {
  value: Rails | undefined;
  disabled?: boolean;
  onChange(value: Rails | undefined): void;
}) {
  return (
    <>
      {RAILS.map(({ rail, name }) => (
        <NumberField
          key={rail}
          label={`${name} (mA)`}
          optional
          min="0"
          step="any"
          placeholder="unknown"
          value={value?.[rail]}
          disabled={disabled}
          onValue={ma => onChange(withRail(value, rail, ma))}
        />
      ))}
    </>
  );
}
