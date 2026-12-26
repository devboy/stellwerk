import { TextField } from '../design';
import { FormSection } from '../views/ui/FormSection';
import { NumberField } from '../views/ui/NumberField';
import type { CatalogDraft } from './draftMerge';
import { KindFields } from './KindFields';
import { PowerFields } from './PowerFields';

type Props = { draft: CatalogDraft; locked: boolean; onChange(fields: Partial<CatalogDraft>): void };

/** What the module is called, how big it is and what it draws. */
export function ModuleDetails({ draft, locked, onChange }: Props) {
  return (
    <>
      <FormSection title="The module">
        <div className="form-fields">
          <TextField
            label="Maker"
            value={draft.manufacturer}
            onChange={manufacturer => onChange({ manufacturer })}
            required
            disabled={locked}
          />
          <TextField
            label="Model"
            value={draft.model}
            onChange={model => onChange({ model })}
            required
            disabled={locked}
          />
          <TextField
            label="Edition or colour"
            value={draft.variant}
            onChange={variant => onChange({ variant })}
            disabled={locked}
          />
          <NumberField
            label="Width (HP)"
            min="1"
            step="1"
            value={draft.hp}
            onValue={hp => onChange({ hp: (hp ?? '') as number })}
            required
            disabled={locked}
          />
          <NumberField
            label="Panel height (mm)"
            min="0.1"
            step="0.1"
            value={draft.panelHeightMm}
            onValue={height => onChange({ panelHeightMm: (height ?? '') as number })}
            required
            disabled={locked}
          />
          <NumberField
            label="Depth behind the panel (mm)"
            optional
            min="0"
            step="0.1"
            value={draft.depthMm === '' ? undefined : draft.depthMm}
            onValue={depthMm => onChange({ depthMm: depthMm ?? '' })}
            disabled={locked}
          />
        </div>
      </FormSection>
      <FormSection title="What it does" hint="Up to three, the main one first: click them in that order.">
        <KindFields value={draft.does} disabled={locked} onChange={does => onChange({ does })} />
      </FormSection>
      <FormSection title="Power" hint="What it draws from each rail, and where that is written.">
        <PowerFields value={draft} disabled={locked} onChange={onChange} />
      </FormSection>
    </>
  );
}
