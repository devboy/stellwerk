import { SelectField, TextField } from '../design';
import type { Port } from '../generated/contracts';
import { physicalType } from '../model/libraryDraft';
import { ColorInput } from './ColorInput';

const DIRECTIONS: readonly (readonly [Port['direction'], string])[] = [
  ['in', 'In'],
  ['out', 'Out'],
  ['both', 'Both ways'],
  ['unknown', 'Not known'],
];

/** What a jack or touch contact does. */
export function PortFields({
  port,
  onPatch,
  locked,
}: {
  port: Port;
  onPatch(fields: Partial<Port>): void;
  locked: boolean;
}) {
  return (
    <>
      <SelectField
        label="Connection"
        value={physicalType(port)}
        onChange={type =>
          onPatch(type === 'contact' ? { physicalType: 'contact', color: undefined } : { physicalType: 'jack' })
        }
        disabled={locked}
      >
        <option value="jack">Socket</option>
        <option value="contact">Touch contact</option>
      </SelectField>
      <SelectField
        label="Signal goes"
        value={port.direction}
        onChange={direction => onPatch({ direction: direction as Port['direction'] })}
        disabled={locked}
      >
        {DIRECTIONS.map(([value, label]) => (
          <option key={value} value={value}>
            {label}
          </option>
        ))}
      </SelectField>
      <TextField
        label="Signal"
        placeholder="CV, audio…"
        value={port.signal ?? ''}
        onChange={signal => onPatch({ signal: signal || undefined })}
        disabled={locked}
      />
      <TextField
        label="Voltage"
        value={port.voltage ?? ''}
        onChange={voltage => onPatch({ voltage: voltage || undefined })}
        disabled={locked}
      />
      {physicalType(port) === 'jack' && (
        <ColorInput
          label="Ring colour"
          plain="metal"
          value={port.color}
          onValue={color => onPatch({ color })}
          disabled={locked}
        />
      )}
    </>
  );
}
