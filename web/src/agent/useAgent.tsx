import { useEffect } from 'react';
import type { Feature, Workbench } from '../workbench/api.ts';
import { AgentSheet } from './AgentSheet';
import { AgentSign } from './AgentSign';
import { useMadeUpAgent } from './madeUp';
import { useLinkedAgent } from './useLinkedAgent';
import { OFF_NOTES } from './words';

const SHEET = 'agent';

/** Without this the app is built with no trace of the feature: no menu entry and nothing that could connect. */
const OFFERED = import.meta.env.DEV || !!import.meta.env.VITE_AGENT;

/** While developing, `?agent=` shows a state that nothing has to bring about. */
const useAccess =
  import.meta.env.DEV && new URLSearchParams(window.location.search).has('agent') ? useMadeUpAgent : useLinkedAgent;

function useOfferedAgent({ sheet, openSheet, notify }: Workbench): Feature {
  const access = useAccess();
  const note = access.link.state === 'off' ? access.link.note : undefined;
  // The switch can go off while its sheet is shut, which has to be said all the same.
  useEffect(() => {
    if (note && sheet !== SHEET) notify({ text: OFF_NOTES[note] });
  }, [access.link]);
  const open = () => openSheet(SHEET);
  return {
    actions: [
      {
        id: 'agent',
        title: 'Connect an agent',
        words: 'mcp claude codex ai assistant pair code',
        group: 'Studio',
        run: open,
      },
    ],
    sign: access.link.state === 'connected' ? <AgentSign client={access.link.client} onOpen={open} /> : undefined,
    layer: sheet === SHEET ? <AgentSheet {...access} onClose={() => openSheet(null)} /> : null,
  };
}

/** A coding agent working in the open page, at the person's invitation. */
export const useAgent: (workbench: Workbench) => Feature = OFFERED ? useOfferedAgent : () => ({ actions: [] });
