import assert from 'node:assert/strict';
import test from 'node:test';
import { createElement, useState } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { patched } from '../model/testProject.ts';
import type { Around } from '../model/desk/around.ts';
import { useRackInView } from './rackInView.ts';

/** What the hook returns on each of these renders of one component. */
function rendered(renders: readonly Parameters<typeof useRackInView>[0][]) {
  const seen: ReturnType<typeof useRackInView>[] = [];
  function Probe() {
    const [at, setAt] = useState(0);
    seen[at] = useRackInView({ ...renders[at]! });
    // Set while rendering, React renders again at once and keeps what was memoised.
    if (at < renders.length - 1) setAt(at + 1);
    return null;
  }
  renderToStaticMarkup(createElement(Probe));
  return seen;
}

test('the rack in view is one value until something of it changes, and null without a rack', () => {
  const past = [patched()],
    parts = {
      id: 'live',
      document: null,
      project: patched(),
      around: {} as Around,
      change: async () => true,
      past,
      future: [],
      modulesLocked: false,
    };
  // Each render hands the parts over anew, as the workbench does when something else of it has changed.
  const [first, same, changed, none] = rendered([
    parts,
    parts,
    { ...parts, past: [...past, patched()] },
    { ...parts, project: undefined, around: null },
  ]);
  assert.equal(same, first);
  assert.notEqual(changed, first);
  assert.equal(changed!.history.past.length, 2);
  assert.equal(none, null);
});
