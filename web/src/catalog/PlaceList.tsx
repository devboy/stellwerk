import { Button, IconButton } from '../design';
import { FormSection } from '../views/ui/FormSection';
import { NumberField } from '../views/ui/NumberField';

type Props<Field extends string, Place> = {
  title: string;
  hint: string;
  /** What one of them is called. */
  item: string;
  /** Its millimetre fields and their names. */
  fields: readonly (readonly [field: Field, name: string])[];
  /** A new one. */
  blank: Place;
  places: readonly Place[];
  onChange(places: Place[]): void;
  disabled: boolean;
};

/** A list of places on the panel, such as its displays or its screws. */
export function PlaceList<Field extends string, Place extends Record<Field, number>>({
  title,
  hint,
  item,
  fields,
  blank,
  places,
  onChange,
  disabled,
}: Props<Field, Place>) {
  return (
    <FormSection title={title} hint={hint}>
      {places.map((place, index) => (
        <div className="catalog-place" key={index}>
          {fields.map(([field, name]) => (
            <NumberField
              key={field}
              label={`${name} (mm)`}
              min="0"
              step="any"
              value={place[field]}
              onValue={value =>
                onChange(places.map((other, at) => (at === index ? { ...other, [field]: value } : other)))
              }
              disabled={disabled}
            />
          ))}
          <IconButton
            icon="close"
            label={`Remove ${item} ${index + 1}`}
            side="left"
            onClick={() => onChange(places.filter((_, at) => at !== index))}
            disabled={disabled}
          />
        </div>
      ))}
      <Button disabled={disabled} onClick={() => onChange([...places, { ...blank }])}>
        Add a {item}
      </Button>
    </FormSection>
  );
}
