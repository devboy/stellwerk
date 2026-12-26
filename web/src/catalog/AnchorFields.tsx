import { TextField } from '../design';
import type { Control, Port } from '../generated/contracts';
import { NumberField } from '../views/ui/NumberField';
import type { AnchorKind } from './anchors';
import { ControlFields } from './ControlFields';
import { PortFields } from './PortFields';

type Props = {
  kind: AnchorKind;
  item: Port | Control;
  /** The control whose spot a bound one shares. */
  site: Control | null;
  onPatch(fields: Partial<Port> | Partial<Control>): void;
  /** Changes what a control is, which also drops what the new shape cannot have. */
  onReshape(reshape: (control: Control) => Control): void;
  locked: boolean;
};

/** Everything about one jack or control. */
export function AnchorFields({ kind, item, site, onPatch, onReshape, locked }: Props) {
  const bound = kind === 'control' && Boolean((item as Control).physicalBinding);
  return (
    <div className="form-fields">
      <TextField label="Name" value={item.label} onChange={label => onPatch({ label })} disabled={locked} />
      {bound ? (
        <p className="k-small wide">
          {site
            ? `Sits on the same spot as ${site.label}. Choose ${site.label} to move it.`
            : 'The control this shares its spot with is missing.'}
        </p>
      ) : (
        <>
          <NumberField
            label="From the left (mm)"
            step="any"
            value={item.xMm}
            onValue={xMm => onPatch({ xMm })}
            disabled={locked}
          />
          <NumberField
            label="From the top (mm)"
            step="any"
            value={item.yMm}
            onValue={yMm => onPatch({ yMm })}
            disabled={locked}
          />
          <NumberField
            label="Diameter (mm)"
            optional
            min="0.1"
            step="any"
            value={item.diameterMm}
            onValue={diameterMm => onPatch({ diameterMm })}
            disabled={locked}
          />
        </>
      )}
      {kind === 'port' ? (
        <PortFields port={item as Port} onPatch={onPatch} locked={locked} />
      ) : (
        <ControlFields
          control={item as Control}
          bound={bound}
          onPatch={onPatch}
          onReshape={onReshape}
          locked={locked}
        />
      )}
    </div>
  );
}
