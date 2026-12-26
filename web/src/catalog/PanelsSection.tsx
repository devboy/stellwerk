import type { ChangeEvent } from 'react';
import { Button, Field, TextField } from '../design';
import type { Asset, Definition } from '../generated/contracts';
import { withPanel } from '../model/moduleLook';
import { FormSection } from '../views/ui/FormSection';
import { Thumbnail } from '../views/ui/Thumbnail';
import { addPanel, changePanel, removePanel, type Panels } from './panelsDraft';

type Props = {
  /** The module as it is being edited, with its panels. */
  definition: Definition;
  onChange(panels: Panels): void;
  /** Stores a picture for a faceplate. Null while none may be uploaded. */
  upload: ((file: File) => Promise<Asset>) | null;
  disabled: boolean;
};

/** The faceplates the module comes with: seen, added and named. The default one is the module itself, edited below. */
export function PanelsSection({ definition, onChange, upload, disabled }: Props) {
  const panels = definition.variants ?? [];
  const picture = (id: string) => async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (file && upload) onChange(changePanel(definition, id, { panelAsset: await upload(file), drawing: undefined }));
  };
  return (
    <FormSection
      title="Faceplates"
      hint="For a module sold with more than one faceplate. Jacks and controls are the same on each."
    >
      {panels.length > 0 && (
        <ul className="catalog-panels">
          {panels.map(panel => (
            <li key={panel.id}>
              <Thumbnail definition={withPanel(definition, panel.id)} />
              <TextField
                label="Name"
                value={panel.name}
                onChange={name => onChange(changePanel(definition, panel.id, { name }))}
                disabled={disabled}
              />
              {panel.id === definition.defaultVariant ? (
                <p className="k-small">The one edited here.</p>
              ) : (
                <>
                  <TextField
                    label="Finish"
                    value={panel.finish ?? ''}
                    placeholder="black, silver…"
                    onChange={finish => onChange(changePanel(definition, panel.id, { finish: finish || undefined }))}
                    disabled={disabled}
                  />
                  <Field
                    label="Picture, PNG or JPEG"
                    hint={upload ? undefined : 'First say under “Picture of the faceplate” whose it is.'}
                  >
                    {({ id }) => (
                      <input
                        id={id}
                        type="file"
                        accept="image/png,image/jpeg"
                        onChange={picture(panel.id)}
                        disabled={disabled || !upload}
                      />
                    )}
                  </Field>
                  <Button look="remove" disabled={disabled} onClick={() => onChange(removePanel(definition, panel.id))}>
                    Remove
                  </Button>
                </>
              )}
            </li>
          ))}
        </ul>
      )}
      <Button
        disabled={disabled}
        onClick={() => onChange(addPanel(definition, definition.variant || definition.finish || ''))}
      >
        Add a faceplate
      </Button>
    </FormSection>
  );
}
