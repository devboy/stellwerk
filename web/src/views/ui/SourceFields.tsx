import { TextField } from '../../design';
import type { Source } from '../../generated/contracts';

/** Where a value is written: a link and a few words. Both empty means no source. */
export function SourceFields({
  name,
  value,
  disabled,
  onChange,
}: {
  name: string;
  value: Source | undefined;
  disabled?: boolean;
  onChange(value: Source | undefined): void;
}) {
  const set = (change: Partial<Source>) => {
    const next = { url: '', label: '', ...value, ...change };
    onChange(next.url || next.label ? next : undefined);
  };
  return (
    <>
      <TextField
        label={`${name}: link`}
        type="url"
        value={value?.url ?? ''}
        disabled={disabled}
        onChange={url => set({ url })}
      />
      <TextField
        label={`${name}: where it says so`}
        value={value?.label ?? ''}
        disabled={disabled}
        onChange={label => set({ label })}
      />
    </>
  );
}
