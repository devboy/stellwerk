import { TextField } from '../design';

type Props = {
  label: string;
  /** What the part looks like without a colour. */
  plain: string;
  value: string | undefined;
  onValue(value: string | undefined): void;
  disabled: boolean;
};

/** A colour of a piece of hardware, typed as "#rrggbb". Left empty it is the usual one. */
export function ColorInput({ label, plain, value, onValue, disabled }: Props) {
  return (
    <TextField
      label={label}
      value={value ?? ''}
      pattern="#[0-9a-fA-F]{6}"
      title="A colour as #rrggbb"
      placeholder={`#rrggbb or ${plain}`}
      onChange={next => onValue(next || undefined)}
      disabled={disabled}
    />
  );
}
