import { MAX_MODULE_KINDS, MODULE_KIND_NAMES, type Definition } from '../generated/contracts.ts';

type Kinds = NonNullable<Definition['does']>;
type Props = { value: Definition['does']; disabled: boolean; onChange(value: Definition['does']): void };

/** The kinds a module is, numbered in the order that says which is the main one. */
export function KindFields({ value = [], disabled, onChange }: Props) {
  return (
    <div className="form-actions" role="group" aria-label="What it does">
      {(Object.keys(MODULE_KIND_NAMES) as Kinds).map(kind => {
        const place = value.indexOf(kind);
        const chosen = place >= 0;
        const toggle = () => {
          const next = chosen ? value.filter(other => other !== kind) : [...value, kind];
          onChange(next.length ? next : undefined);
        };
        return (
          <button
            key={kind}
            type="button"
            aria-pressed={chosen}
            disabled={disabled || (!chosen && value.length >= MAX_MODULE_KINDS)}
            onClick={toggle}
          >
            {chosen && value.length > 1 ? `${place + 1}. ` : ''}
            {MODULE_KIND_NAMES[kind]}
          </button>
        );
      })}
    </div>
  );
}
