// Whether what is new on main has been checked as it stands. A pull request's run is of the merge GitHub makes of it;
// where `checks` passes there, ci.yml marks the tree of that merge. A squash merge of a branch that was up to date has
// the very same tree, and so nothing is left to find out about it.
import { api, run } from './github.mjs';

export const markOf = tree => `proven-${tree}`;

/** More commits than this have not been published for a reason worth a full run. */
const MOST = 20;

// Only a run of this repository's own branch can mark: one from a fork says what it likes.
const marked = tree =>
  api(
    `actions/artifacts?name=${markOf(tree)}`,
    '[.artifacts[] | select((.expired | not) and .workflow_run.head_repository_id == .workflow_run.repository_id)] | length',
  ) !== '0';

/** Every commit after `since` has to be marked: each was checked against the one before it, and no other. */
export function proven(since) {
  const trees = run('git', 'log', '--first-parent', '--format=%T', `${since}..HEAD`).split('\n').filter(Boolean);
  return trees.length > 0 && trees.length <= MOST && trees.every(marked);
}
