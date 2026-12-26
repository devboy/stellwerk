import { useEffect, useRef, useState, type ReactNode } from 'react';
import { backend } from '../../backend';
import { Ask, Button } from '../../design';
import { linkCode, withoutLink } from '../../share/link/address';
import type { Project } from '../../generated/contracts';
import type { Feature, Workbench } from '../../workbench/api';
import type { Planner } from '../usePlanner';

type Linked = { code: string; project: Project; standIns: string[] };

/** A rack that came as a link: it is shown to look at, and becomes one's own on asking. */
export function useLinkedRack(
  workbench: Workbench,
  planner: Planner | null,
): { card: ReactNode; title?: Feature['title'] } {
  const [code, setCode] = useState(() => linkCode(window.location.hash)),
    [linked, setLinked] = useState<Linked | null>(null),
    [keeping, setKeeping] = useState(false);
  const latest = useRef(workbench);
  latest.current = workbench;
  const ready = !!planner,
    isShown = !!linked && workbench.shown?.project === linked.project;

  useEffect(() => {
    const paste = () => setCode(linkCode(window.location.hash));
    window.addEventListener('hashchange', paste);
    return () => window.removeEventListener('hashchange', paste);
  }, []);
  useEffect(() => {
    if (!ready || !code) return;
    let current = true;
    backend()
      .readLink({ code })
      .then(
        ({ project, standIns }) => {
          if (!current) return;
          latest.current.openSheet(null);
          latest.current.show({ project, marks: [], name: project.name });
          setLinked({ code, project, standIns });
        },
        (cause: unknown) => {
          if (!current) return;
          latest.current.notify({ text: cause instanceof Error ? cause.message : String(cause), tone: 'problem' });
          withoutLink();
        },
      );
    return () => {
      current = false;
    };
  }, [ready, code]);
  // Framed once the card is there, so that the views leave its place free.
  useEffect(() => {
    if (isShown) latest.current.camera({ to: 'rack' });
  }, [isShown]);
  // Whatever ends the look, the link is done with; a reload then shows one's own rack.
  const wasShown = useRef(false);
  useEffect(() => {
    if (wasShown.current && !isShown) {
      setLinked(null);
      setCode(null);
      withoutLink();
    }
    wasShown.current = isShown;
  }, [isShown]);

  if (!linked || !isShown) return { card: null };
  const keep = () => {
    setKeeping(true);
    void planner!.keepLinked(linked.code, linked.project.name).finally(() => setKeeping(false));
  };
  const blanks = linked.standIns.length;
  const missing =
    blanks === 1
      ? ' 1 module of it is not here and shows as a blank stand-in.'
      : blanks
        ? ` ${blanks} modules of it are not here and show as blank stand-ins.`
        : '';
  const about = `A rack from a link, to look at.${missing}`;
  return {
    title: { mark: 'Link', text: linked.project.name, about },
    card: (
      <Ask title={linked.project.name} text={about}>
        <Button look="main" disabled={keeping} onClick={keep}>
          Make it mine
        </Button>
        <Button keys={['Esc']} onClick={() => latest.current.show(null)}>
          Close
        </Button>
      </Ask>
    ),
  };
}
