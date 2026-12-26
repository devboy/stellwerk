import { Toggle } from '../design';
import { RailFields } from '../views/ui/RailFields';
import { SourceFields } from '../views/ui/SourceFields';
import type { CatalogDraft } from './draftMerge';

type Power = Pick<CatalogDraft, 'passive' | 'power' | 'powerSource'>;

/** What a module draws and where that is written. A passive module draws nothing. */
export function PowerFields({
  value: { passive, power, powerSource },
  disabled,
  onChange,
}: {
  value: Power;
  disabled: boolean;
  onChange(value: Partial<Power>): void;
}) {
  return (
    <>
      <Toggle
        label="Passive"
        detail="Draws no power"
        on={passive}
        disabled={disabled}
        onChange={on => onChange(on ? { passive: true, power: undefined } : { passive: false })}
      />
      {!passive && (
        <div className="form-fields">
          <RailFields value={power} disabled={disabled} onChange={next => onChange({ power: next })} />
        </div>
      )}
      <div className="form-fields form-fields--long">
        <SourceFields
          name="Power figures"
          value={powerSource}
          disabled={disabled}
          onChange={next => onChange({ powerSource: next })}
        />
      </div>
    </>
  );
}
