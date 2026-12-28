/** The link of this tab to the agent bridge, as the views take it. */
import { useEffect, useState, useSyncExternalStore } from 'react';
import { useEdits } from '../workbench/studioEdits';
import type { AgentAccess } from './link';
import { browserPorts } from './link/browser';
import { createLink } from './link/machine';

export function useLinkedAgent(): AgentAccess {
  const edits = useEdits();
  const [link] = useState(() => createLink({ ...browserPorts(), edits }));
  const state = useSyncExternalStore(link.subscribe, link.state);
  useEffect(() => link.switchOff, [link]);
  return { link: state, doings: link };
}
