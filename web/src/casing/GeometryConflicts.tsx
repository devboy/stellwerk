import { Button } from '../design';
import type { GeometryConflict } from './formDraft';

type Props = { conflicts: readonly GeometryConflict[]; disabled: boolean; onKeepMine(): void; onDiscardMine(): void };

/** What was changed here and in the case meanwhile, to be decided before saving. */
export function GeometryConflicts({ conflicts, disabled, onKeepMine, onDiscardMine }: Props) {
  return (
    <section className="geometry-conflict" aria-live="polite" aria-label="Changed in two places">
      <strong>The case was changed elsewhere meanwhile</strong>
      <p>Some of what you changed was changed there too. Decide before you save.</p>
      <ul>
        {conflicts.map(({ path, local, incoming }) => (
          <li key={path}>
            <code>{path}</code>: yours {String(local ?? '(empty)')}, theirs {String(incoming ?? '(empty)')}
          </li>
        ))}
      </ul>
      <div className="form-actions">
        <Button disabled={disabled} onClick={onKeepMine}>
          Keep mine
        </Button>
        <Button disabled={disabled} onClick={onDiscardMine}>
          Discard mine
        </Button>
      </div>
    </section>
  );
}
