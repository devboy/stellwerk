import type { ComponentProps } from 'react';
import { Field } from '../../design';
import { NumberInput } from './NumberInput';

/** A number with its label. The unit belongs to the label, so that it is read out with it. */
export function NumberField({
  label,
  hint,
  ...input
}: ComponentProps<typeof NumberInput> & { label: string; hint?: string }) {
  return (
    <Field label={label} hint={hint}>
      {({ id, describedBy }) => <NumberInput {...input} id={id} aria-describedby={describedBy} />}
    </Field>
  );
}
