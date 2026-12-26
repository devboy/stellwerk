import { SelectField } from '../design';
import type { Control } from '../generated/contracts';
import {
  isRound,
  resolveControlPhysicalType,
  takesAxis,
  takesColor,
  takesSlot,
  takesSweep,
} from '../hardware/controlPhysicalType';
import { controlWithKind } from '../model/libraryDraft';
import { NumberField } from '../views/ui/NumberField';
import { ColorInput } from './ColorInput';
import { KnobLookFields } from './KnobLookFields';

type Props = {
  control: Control;
  /** It shares the spot of another, which says what it looks like. */
  bound: boolean;
  onPatch(fields: Partial<Control>): void;
  onReshape(reshape: (control: Control) => Control): void;
  locked: boolean;
};

type Type = NonNullable<Control['physicalType']>;
const KINDS: readonly (readonly [Control['kind'], string])[] = [
  ['knob', 'Knob'],
  ['fader', 'Fader'],
  ['switch', 'Switch'],
  ['button', 'Button'],
  ['encoder', 'Encoder'],
  ['joystick', 'Joystick'],
];
const TYPE_NAMES: Record<string, string> = {
  pushbutton: 'Push button',
  touchpad: 'Touch pad',
  toggle: 'Toggle lever',
  slide: 'Slide switch',
  'rotary-selector': 'Rotary switch',
};
const BUILT: Partial<Record<Control['kind'], readonly Type[]>> = {
  button: ['pushbutton', 'touchpad'],
  switch: ['toggle', 'slide', 'rotary-selector'],
};
const RANGE = [
  ['min', 'Lowest'],
  ['max', 'Highest'],
  ['step', 'Step'],
] as const;
const CAPS = [
  ['capWidthMm', 'Cap width (mm)'],
  ['capLengthMm', 'Cap length (mm)'],
] as const;
const SWEEP = [
  ['startDeg', 'First position (°)', '-150'],
  ['endDeg', 'Last position (°)', '150'],
] as const;

/** What a control is, what it can be set to, and what it looks like. */
export function ControlFields({ control, bound, onPatch, onReshape, locked }: Props) {
  const built = BUILT[control.kind];
  return (
    <>
      <SelectField
        label="Kind"
        value={control.kind}
        onChange={kind => onReshape(current => controlWithKind(current, kind as Control['kind']))}
        disabled={locked}
      >
        {KINDS.map(([value, label]) => (
          <option key={value} value={value}>
            {label}
          </option>
        ))}
      </SelectField>
      {control.kind !== 'joystick' &&
        RANGE.map(([field, label]) => (
          <NumberField
            key={field}
            label={label}
            optional
            step="any"
            value={control[field]}
            onValue={value => onPatch({ [field]: value })}
            disabled={locked}
          />
        ))}
      {!bound && (
        <>
          {built && (
            <SelectField
              label="Built as"
              value={control.physicalType ?? ''}
              disabled={locked}
              hint={
                control.kind === 'switch' && control.options?.some(option => option !== '')
                  ? 'A rotary switch has no named positions.'
                  : undefined
              }
              onChange={type =>
                onReshape(current =>
                  controlWithKind(
                    { ...current, physicalType: (type || undefined) as Control['physicalType'] },
                    current.kind,
                  ),
                )
              }
            >
              <option value="">Usual ({TYPE_NAMES[resolveControlPhysicalType(control) ?? '']?.toLowerCase()})</option>
              {built.map(type => (
                <option
                  key={type}
                  value={type}
                  disabled={type === 'rotary-selector' && control.options?.some(option => option !== '')}
                >
                  {TYPE_NAMES[type]}
                </option>
              ))}
            </SelectField>
          )}
          {takesAxis(control) && (
            <>
              <SelectField
                label="Moves"
                value={control.axis ?? ''}
                onChange={axis => onPatch({ axis: axis ? 'horizontal' : undefined, angleDeg: undefined })}
                disabled={locked}
              >
                <option value="">Up and down</option>
                <option value="horizontal">Left and right</option>
              </SelectField>
              <NumberField
                label="Tilt from upright (°)"
                optional
                min="-180"
                max="180"
                step="any"
                value={control.angleDeg}
                onValue={angleDeg => onPatch({ angleDeg, axis: angleDeg ? undefined : control.axis })}
                disabled={locked}
              />
            </>
          )}
          {takesSlot(control) &&
            CAPS.map(([field, label]) => (
              <NumberField
                key={field}
                label={label}
                optional
                min="0.1"
                max="100"
                step="any"
                value={control[field]}
                onValue={value => onPatch({ [field]: value })}
                disabled={locked}
              />
            ))}
          {takesColor(control) && (
            <ColorInput
              label={resolveControlPhysicalType(control) === 'toggle' ? 'Lever colour' : 'Cap colour'}
              plain={
                isRound(control)
                  ? 'as photographed'
                  : resolveControlPhysicalType(control) === 'toggle'
                    ? 'metal'
                    : 'black'
              }
              value={control.color}
              onValue={color => onPatch({ color })}
              disabled={locked}
            />
          )}
          {isRound(control) && <KnobLookFields control={control} onChange={onPatch} disabled={locked} />}
          {takesSweep(control) &&
            SWEEP.map(([field, label, usual]) => (
              <NumberField
                key={field}
                label={label}
                optional
                min="-360"
                max="360"
                step="any"
                placeholder={usual}
                value={control[field]}
                onValue={value => onPatch({ [field]: value })}
                disabled={locked}
              />
            ))}
        </>
      )}
    </>
  );
}
