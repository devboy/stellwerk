import { SelectField, TextField, Field } from '../design';
import { FormSection } from '../views/ui/FormSection';
import type { CatalogDraft } from './draftMerge';
import { PicturePreview } from './PicturePreview';
import type { PanelImage, Permission } from './usePanelImage';

/** What may be done with a picture, in the words of one who has it. */
const PERMISSIONS: readonly (readonly [Permission, string])[] = [
  ['own', 'I took myself'],
  ['open-licence', 'is under an open licence'],
  ['maker', 'is the maker’s, used with permission'],
  ['unclear', 'may not be passed on'],
];

/** Where the picture of the faceplate is chosen and fitted onto the panel. */
export function PanelImageSection({
  image,
  draft,
  locked,
}: {
  image: PanelImage;
  draft: CatalogDraft;
  locked: boolean;
}) {
  const { permission, choosePermission, source, typeSource, pick, message } = image;
  const shown = Boolean(draft.panelAsset || image.pendingPicture.url);
  return (
    <FormSection
      title="Picture of the faceplate"
      hint="The picture stays with your rack. Saving everything or exporting the module takes it along."
    >
      <div className="form-fields">
        <SelectField
          label="This picture"
          value={permission}
          onChange={value => choosePermission(value as Permission)}
          disabled={locked}
        >
          <option value="" disabled>
            Whose is it?
          </option>
          {PERMISSIONS.map(([value, label]) => (
            <option key={value} value={value}>
              {label}
            </option>
          ))}
        </SelectField>
        <TextField
          label="Link to it"
          type="url"
          placeholder="if there is one"
          value={source.url}
          disabled={locked}
          onChange={url => typeSource(url ? { ...source, url } : { url, label: '' })}
        />
      </div>
      <Field label="Choose a PNG or JPEG" hint={permission ? undefined : 'Say whose the picture is first.'}>
        {({ id }) => (
          <input id={id} type="file" accept="image/png,image/jpeg" onChange={pick} disabled={locked || !permission} />
        )}
      </Field>
      {shown ? (
        <PicturePreview image={image} draft={draft} locked={locked} />
      ) : (
        <p className="k-small">No picture of your own. The drawn faceplate is used.</p>
      )}
      {message && <p role="status">{message}</p>}
    </FormSection>
  );
}
