import { useEffect, useRef, useState } from 'react';
import { IconButton, Search } from '../../design';
import type { Control, Definition, Instance } from '../../generated/contracts';
import { setControlValue } from '../../model/commands';
import type { ModulePart } from '../scene';
import { hasSetting } from '../../hardware/controlPhysicalType';
import { describeRange } from '../../hardware/controlPose';
import { controlInputState } from '../../model/controlValueEditor';
import { controlDisplayLabel } from '../../model/libraryDraft';
import type { Workbench } from '../../workbench/api';
import { useSavedText } from '../useSavedText';

type Props = {
  workbench: Workbench;
  instance: Instance;
  definition: Definition;
  /** The part selected on the panel. Every click on it is a new one. */ part: ModulePart | null;
  onPick(controlId: string | null): void;
};

function Setting({
  workbench: { change },
  instance,
  control,
  label,
  picked,
  part,
  onPick,
}: Omit<Props, 'definition'> & { control: Control; label: string; picked: boolean }) {
  const value = instance.values[control.id],
    effective = value ?? control.default,
    state = (text: string) => controlInputState(control, effective, text);
  const [problem, setProblem] = useState<string>(),
    box = useRef<HTMLInputElement & HTMLSelectElement>(null);
  const save = (next: string | number | boolean | undefined) =>
    change(current => setControlValue(current, instance.id, control.id, next));
  const field = useSavedText(value === undefined ? '' : String(value), async text => {
    const next = state(text);
    setProblem(text && !next.valid ? (next.error ?? 'This value is not possible') : undefined);
    return next.valid && text ? save(next.value) : false;
  });
  useEffect(() => {
    if (picked) box.current?.focus({ preventScroll: true });
  }, [picked, part]);
  const { mode } = state(field.value),
    range = describeRange(control, value);
  return (
    <div
      className="setting"
      data-picked={picked || undefined}
      onFocus={() => {
        if (!picked) onPick(control.id);
      }}
    >
      <label htmlFor={`setting-${control.id}`}>{label}</label>
      {mode === 'number' || mode === 'text' ? (
        <input
          ref={box}
          id={`setting-${control.id}`}
          inputMode={mode === 'number' ? 'decimal' : 'text'}
          {...field}
          onChange={event => field.onChange(event.target.value)}
          placeholder={control.default === undefined ? undefined : String(control.default)}
          aria-invalid={!!problem || undefined}
        />
      ) : (
        <select
          ref={box}
          id={`setting-${control.id}`}
          value={value === undefined ? '' : String(value)}
          onChange={event => {
            const next = state(event.target.value);
            if (next.valid) void save(next.value);
          }}
        >
          <option value="" disabled>
            Not set
          </option>
          {(mode === 'boolean' ? ['false', 'true'] : (control.options ?? [])).map(option => (
            <option key={option} value={option}>
              {mode === 'boolean' ? (option === 'true' ? 'On' : 'Off') : option}
            </option>
          ))}
        </select>
      )}
      <IconButton
        icon="close"
        label="Forget this setting"
        side="left"
        onClick={() => {
          field.onChange(null);
          onPick(null);
          if (value !== undefined) void save(undefined);
        }}
      />
      {problem ? (
        <p role="alert">{problem}</p>
      ) : (
        (picked || (value !== undefined && range === 'Written down only')) && range && <p>{range}</p>
      )}
    </div>
  );
}

/** The positions of controls that have been written down, and the one just picked on the panel. */
export function ModuleSettings({ workbench, instance, definition, part, onPick }: Props) {
  const controls = definition.controls.filter(hasSetting);
  const picked = part?.kind === 'control' ? part.id : null;
  const [adding, setAdding] = useState(false),
    shown = controls.filter(({ id }) => instance.values[id] !== undefined || id === picked),
    label = (control: Control) => controlDisplayLabel(controls, control);
  if (!controls.length) return null;
  const find = (query: string) =>
    controls
      .filter(
        control =>
          !shown.includes(control) && label(control).toLocaleLowerCase().includes(query.trim().toLocaleLowerCase()),
      )
      .map(control => ({ key: control.id, title: label(control), detail: control.kind }));
  return (
    <section className="settings" aria-label="Settings">
      <header>
        <h3 className="k-heading">Settings</h3>
        <IconButton icon="plus" label="Write down a setting" side="left" onClick={() => setAdding(true)} />
      </header>
      {adding ? (
        <Search
          label="Find a control"
          placeholder="Knob, switch"
          find={find}
          onPick={({ key }) => {
            setAdding(false);
            onPick(key);
          }}
          onClose={() => setAdding(false)}
        />
      ) : (
        <div className="settings__list">
          {shown.map(control => (
            <Setting
              key={control.id}
              workbench={workbench}
              instance={instance}
              control={control}
              label={label(control)}
              picked={control.id === picked}
              part={part}
              onPick={onPick}
            />
          ))}
          {!shown.length && <p className="k-small">Click a knob or switch to write down how it is set.</p>}
        </div>
      )}
    </section>
  );
}
