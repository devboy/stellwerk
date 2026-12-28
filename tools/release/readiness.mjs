// Whether a pull request may be joined into main, by what GitHub knows of its last commit.

/** What people say of a commit once they have looked: `approve.mjs` sets these as statuses. */
export const SAID = { review: 'review' };

/**
 * What still stands in its way, in words; nothing when it may go in.
 * `joined` are the branches that go in before it, which it may be built on.
 */
export function hindrances({ state, isDraft, baseRefName, statusCheckRollup, mergeStateStatus }, joined) {
  const found = [];
  if (state !== 'OPEN') return [`it is ${state.toLowerCase()}`];
  if (isDraft) found.push('it is a draft');
  if (baseRefName !== 'main' && !joined.includes(baseRefName))
    found.push(`it is built on ${baseRefName}, which is not in yet`);
  if (mergeStateStatus === 'DIRTY') found.push('it conflicts with main');

  const last = name => statusCheckRollup.filter(check => (check.name ?? check.context) === name).at(-1);
  const passed = name => [last(name)?.conclusion, last(name)?.state].includes('SUCCESS');
  if (!passed('checks')) found.push(last('checks')?.conclusion ? 'its checks are red' : 'its checks are not done');
  if (!passed(SAID.review)) found.push('nobody has said yet that they looked at it');
  return found;
}
