import { Choice } from '../design';
import type { AnchorMove } from './useAnchorMove';

const point = ({ x, y }: { x: number; y: number }) => `${x.toFixed(1)}, ${y.toFixed(1)}`;
/** "port:CV in (cv-1)" as the name alone. */
const nameOf = (excluded: string) => excluded.replace(/^(port|control):| \([^()]*\)$/g, '');

/** Whether jacks and controls stay where they are or move along with the new fitting, and what would move. */
export function AnchorMoveChoice({
  move: { choice, setChoice, preview, sameFile },
  locked,
}: {
  move: AnchorMove;
  locked: boolean;
}) {
  return (
    <div className="form-group">
      {(preview?.eligible || choice === 'rebase') && (
        <Choice
          label="Jacks and controls"
          titled
          value={choice}
          options={[
            { value: 'keep', label: 'Leave them where they are' },
            { value: 'rebase', label: 'Move them with the picture' },
          ]}
          onChange={next => {
            if (!locked) setChoice(next);
          }}
        />
      )}
      {!preview?.eligible && (
        <p className="k-small">
          {preview
            ? `Jacks and controls cannot be moved along: ${preview.excluded.map(nameOf).join(', ')}.`
            : sameFile
              ? 'Jacks and controls stay where they are while the current picture is being read.'
              : 'Jacks and controls stay where they are. Moving them along is only possible with the very file used before.'}
        </p>
      )}
      {choice === 'rebase' && preview?.eligible && (
        <ul className="catalog-moves">
          {preview.sites.map(site => (
            <li key={`${site.kind}:${site.id}`}>
              {site.label}: {point(site.before)} → {point(site.proposed)} mm
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
