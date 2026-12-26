import { useRef, useState, type ComponentProps } from 'react';

type Props = Omit<ComponentProps<'input'>, 'type' | 'value' | 'onChange' | 'onFocus' | 'onBlur' | 'onKeyDown'> & {
  value: number | undefined;
  /** May be left empty, which reports undefined. Otherwise leaving it empty brings the number back. */
  optional?: boolean;
  onValue(value: number | undefined): void;
};

/**
 * A number that can be typed in peace. Halfway through "9.5" the browser reports no value at all, so the field shows
 * what was typed until it is left. As long as that is not a number, the one from before counts, never a part of it.
 */
export function NumberInput({ value, optional = false, onValue, ...input }: Props) {
  const [typed, setTyped] = useState<string | null>(null);
  const before = useRef(value);
  return (
    <input
      {...input}
      type="number"
      value={typed ?? (value === undefined || Number.isNaN(value) ? '' : String(value))}
      onFocus={() => {
        before.current = value;
      }}
      onChange={({ target: { value: text, validity } }) => {
        setTyped(text);
        onValue(text ? Number(text) : optional && !validity.badInput ? undefined : before.current);
      }}
      onKeyDown={({ key, currentTarget }) => {
        if (key === 'Enter' && !currentTarget.validity.badInput) setTyped(null);
      }}
      onBlur={() => setTyped(null)}
    />
  );
}
