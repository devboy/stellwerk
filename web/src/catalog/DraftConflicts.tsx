import { Button } from '../design';
import type { DraftConflict } from './draftMerge';

type Props = {
  conflicts: readonly DraftConflict[];
  reviewed: boolean;
  disabled: boolean;
  onKeepMine(): void;
  onTakeTheirs(): void;
};

/** What was changed here and in the library meanwhile, to be decided before saving. */
export function DraftConflicts({ conflicts, reviewed, disabled, onKeepMine, onTakeTheirs }: Props) {
  return (
    <section className="catalog-conflicts" aria-label="Changed in two places" role="status">
      <h3 className="k-heading">This module was changed elsewhere meanwhile</h3>
      <p>What you entered is still in the form. Look through the differences before you save.</p>
      <ul>
        {conflicts.map(({ path, draft, incoming }) => (
          <li key={path}>
            <strong>{path}</strong>: yours <code>{JSON.stringify(draft)}</code>, theirs{' '}
            <code>{JSON.stringify(incoming)}</code>
          </li>
        ))}
      </ul>
      <div className="form-actions">
        <Button disabled={disabled} onClick={onTakeTheirs}>
          Discard mine and take theirs
        </Button>
        <Button disabled={disabled} onClick={onKeepMine}>
          Keep mine
        </Button>
      </div>
      {reviewed && <p>Yours are kept. Save to apply them, or discard them above.</p>}
    </section>
  );
}
