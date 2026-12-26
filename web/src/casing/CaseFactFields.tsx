import type { CaseLimits } from '../generated/contracts';
import { NumberField } from '../views/ui/NumberField';
import { RailFields } from '../views/ui/RailFields';
import { SourceFields } from '../views/ui/SourceFields';

const DEPTHS = [
  ['moduleDepthMm', 'Module depth, at least (mm)'],
  ['depthAboveSupplyMm', 'Module depth above a supply (mm)'],
] as const;

/** What the case can take: the current its supplies give, all together, and the room behind the panels. */
export function CaseFactFields({
  value = {},
  disabled,
  onChange,
}: {
  value: CaseLimits | undefined;
  disabled: boolean;
  onChange(value: CaseLimits | undefined): void;
}) {
  // A field left empty leaves the file, so no key stays behind that the saved case would not have.
  const set = <Key extends keyof CaseLimits>(key: Key, next: CaseLimits[Key]) => {
    const changed = { ...value, [key]: next };
    if (!next) delete changed[key];
    onChange(Object.keys(changed).length ? changed : undefined);
  };
  return (
    <>
      <div className="form-fields">
        <RailFields value={value.supplyMa} disabled={disabled} onChange={supplyMa => set('supplyMa', supplyMa)} />
      </div>
      <div className="form-fields">
        {DEPTHS.map(([key, label]) => (
          <NumberField
            key={key}
            label={label}
            optional
            min="0"
            step="any"
            placeholder="unknown"
            value={value[key]}
            disabled={disabled}
            onValue={mm => set(key, mm)}
          />
        ))}
      </div>
      <div className="form-fields form-fields--long">
        <SourceFields
          name="Supply figures"
          value={value.supplySource}
          disabled={disabled}
          onChange={source => set('supplySource', source)}
        />
      </div>
    </>
  );
}
