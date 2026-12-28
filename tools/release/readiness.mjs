// Whether a pull request may be joined into main, by what GitHub knows of its last commit.

/** What people say of a commit once they have looked: `approve.mjs` sets these as statuses. */
export const SAID = { review: 'review', pictures: 'pictures seen' };

/** How long a pull request waits for one of GitHub's Macs before its pictures are taken by hand. */
const MAC_MS = 10 * 60_000,
  NO_MAC = 'no Mac has come for its pictures: take them with pictures.sh, then approve them';

/**
 * What still stands in its way, in words; nothing when it may go in.
 * `joined` are the branches that go in before it, which it may be built on.
 */
export function hindrances(
  { state, isDraft, baseRefName, statusCheckRollup, mergeStateStatus },
  joined,
  now = Date.now(),
) {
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
  // Where nothing that is drawn has changed, none are taken.
  const none = last('pictures')?.conclusion === 'SKIPPED' && passed('drawn');
  if (!none && !passed('pictures') && !passed(SAID.pictures)) {
    const taking = last('pictures');
    if (!taking) found.push('its pictures were never taken: update its branch with main');
    else if (taking.conclusion === 'CANCELLED') found.push(NO_MAC);
    else if (taking.conclusion) found.push('its pictures differ: look at them, then approve them');
    else if (taking.status === 'QUEUED' && now - Date.parse(taking.startedAt) > MAC_MS) found.push(NO_MAC);
    else found.push('its pictures are being taken');
  }
  return found;
}
