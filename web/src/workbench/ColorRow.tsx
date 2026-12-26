import { useEffect, useRef } from 'react';
import { Swatch } from '../design';
import { colorName, PALETTE } from '../model/cableColor';

/** The colours a cable comes in, with their numbers, and any other one. */
export function ColorRow({ value, onPick }: { value: string | undefined; onPick(color: string): void }) {
  const custom = useRef<HTMLInputElement>(null),
    pick = useRef(onPick),
    own = !!value && !PALETTE.includes(value);
  pick.current = onPick;
  useEffect(() => {
    // React reports every step of dragging in the colour dialog; only its result is worth saving.
    const input = custom.current!,
      report = () => pick.current(input.value);
    input.addEventListener('change', report);
    return () => input.removeEventListener('change', report);
  }, []);
  useEffect(() => {
    custom.current!.value = value ?? '#ffffff';
  }, [value]);
  return (
    <div className="cable-menu__row" role="group" aria-label="Colour">
      {PALETTE.map((color, index) => (
        <Swatch
          key={color}
          color={color}
          name={`Colour ${index + 1}, ${colorName(color)}`}
          on={value === color}
          onClick={() => {
            if (color !== value) onPick(color);
          }}
        />
      ))}
      <input
        ref={custom}
        type="color"
        className="other-colour"
        aria-label="Another colour"
        title="Another colour"
        data-chosen={own || undefined}
      />
    </div>
  );
}
