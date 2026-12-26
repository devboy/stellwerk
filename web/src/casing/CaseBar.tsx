import { Button, Choice, Keys } from '../design';
import { keyNames } from '../workbench/keys';
import { DOEPFER_CASE } from '../model/libraryCases';
import type { CaseSize, SizeRange } from '../model/caseSizes';
import { rowsShown, SizeField, Stepper } from './SizeControls';
import './casing.css';

type Props = {
  /** The names to choose from: the library's cases, and the rack's own where the library has none like it. */
  cases: readonly string[];
  chosen: string;
  /** Missing for a case that has its real size, together with its range. */
  size: CaseSize | undefined;
  range: SizeRange | undefined;
  /** What the maker calls a case of this size, where it builds one. */
  model: string | undefined;
  /** The Doepfer case this one would become. */
  like: CaseSize;
  /** What the change costs, such as "3 modules to the desk". */
  cost: string;
  onCase(name: string): void;
  onSize(size: Partial<CaseSize>): void;
  onDone(): void;
  onBack(): void;
};

const ANGLE_STEP = 5;

/** Everything about the case that can be chosen, in the place of the hint line. */
export function CaseBar({ cases, chosen, size, range, model, like, cost, onCase, onSize, onDone, onBack }: Props) {
  return (
    <div className="case-bar-place" data-covers="bottom">
      <div
        className={`case-bar k-bar k-ui${size?.depth === undefined ? '' : ' case-bar--many'}`}
        role="toolbar"
        aria-label="Case"
      >
        <Choice
          label="Case"
          value={chosen}
          options={cases.map(name => ({ value: name, label: name }))}
          onChange={onCase}
        />
        {size && range ? (
          <>
            <SizeField name="Width" unit="HP" value={size.hp} common={range.commonHp} onValue={hp => onSize({ hp })} />
            <Stepper
              name="Rows"
              what="row"
              value={size.rows}
              range={range.rows}
              step={1}
              shown={rowsShown(size)}
              onValue={rows => onSize({ rows })}
            />
            {size.angle !== undefined && range.angle && (
              <Stepper
                name="Angle"
                what="step"
                value={size.angle}
                range={range.angle}
                step={ANGLE_STEP}
                shown={`${size.angle}°`}
                onValue={angle => onSize({ angle })}
              />
            )}
            {size.base !== undefined && (
              <Choice
                label="Base"
                value={size.base ? 'with' : 'none'}
                options={[
                  { value: 'none', label: 'No base' },
                  { value: 'with', label: 'With base' },
                ]}
                onChange={base => onSize({ base: base === 'with' })}
              />
            )}
            {size.depth !== undefined && range.depth && (
              <SizeField
                name="Depth"
                unit="mm"
                value={size.depth}
                common={range.depth.common}
                onValue={depth => onSize({ depth })}
              />
            )}
            {size.tilt !== undefined && range.tilts && (
              <Choice
                label="Tilt"
                value={String(size.tilt)}
                options={range.tilts.map(tilt => ({ value: String(tilt), label: tilt ? `${tilt}°` : 'Flat' }))}
                onChange={tilt => onSize({ tilt: Number(tilt) })}
              />
            )}
            {model && <span className="case-bar__model">{model}</span>}
          </>
        ) : (
          <div className="case-bar__group">
            <span>This is its real size.</span>
            <Button onClick={() => onCase(DOEPFER_CASE.name)}>
              {DOEPFER_CASE.name}, {like.hp} HP
            </Button>
          </div>
        )}
        {cost && <output className="case-bar__cost">{cost}</output>}
        <span className="case-bar__end">
          <button type="button" className="k-button k-button--plain" onClick={onBack}>
            <span>Back</span>
            <Keys names={['Esc']} />
          </button>
          <Button look="main" keys={keyNames('enter')} onClick={onDone}>
            Done
          </Button>
        </span>
      </div>
    </div>
  );
}
