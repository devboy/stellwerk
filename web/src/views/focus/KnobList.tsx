import { IconButton } from '../../design';
import type { NotedPosition } from '../../model/knobPosition';

/** Where the knobs, sliders and switches of a module were left. Pointing at one shows it on the panel. */
export function KnobList({
  noted,
  onPoint,
  onChoose,
  onForget,
}: {
  noted: readonly NotedPosition[];
  onPoint(controlId: string | null): void;
  onChoose(controlId: string): void;
  onForget(controlId: string): void;
}) {
  return (
    <section className="knobs" aria-label="Knob positions">
      <h3 className="k-heading">Knob positions</h3>
      {noted.length ? (
        <ul>
          {noted.map(({ control: { id }, label, words }) => (
            <li key={id} onPointerEnter={() => onPoint(id)} onPointerLeave={() => onPoint(null)}>
              <button
                type="button"
                onFocus={() => onPoint(id)}
                onBlur={() => onPoint(null)}
                onClick={() => onChoose(id)}
              >
                <span>{label}</span>
                <b>{words}</b>
              </button>
              <IconButton
                icon="close"
                label={`Forget ${label}`}
                side="left"
                onClick={() => {
                  onPoint(null);
                  onForget(id);
                }}
              />
            </li>
          ))}
        </ul>
      ) : (
        <p className="k-small">Turn a knob to remember where it stands.</p>
      )}
    </section>
  );
}
