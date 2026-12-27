import { messageOf } from '../../loading/parts.ts';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { backend } from '../../backend';
import { useGear } from '../../client/gear';
import { knownDesk } from '../../model/desk/knownDesk';
import { deskOfOne } from '../../model/desk/ownDesk';
import { Ask, Button } from '../../design';
import { askedFor, withoutLink, type Asked } from '../../share/link/address';
import type { LinkedTable, Project } from '../../generated/contracts';
import type { Feature, Workbench } from '../../workbench/api';
import { RACK_ID } from '../model/workspace';
import type { Planner } from '../usePlanner';

type Linked = { code: string; about: string; project: Project; standIns: string[]; table?: LinkedTable };

/** A rack that came without a desk stands on one of its own: nothing of one's own is beside it. */
const alone = (project: Project): LinkedTable => ({ desk: deskOfOne(RACK_ID), racks: { [RACK_ID]: project } });

/** An example is looked at and kept like whatever else comes as a link; null if there is none of that name. */
async function find(asked: Asked) {
  if ('code' in asked) return { code: asked.code };
  const { examples } = await backend().loadExamples(),
    example = examples.find(({ name }) => name === asked.example);
  return example ? { code: example.link, example } : null;
}

/** A rack that came as a link: it is shown to look at, and becomes one's own on asking. */
export function useLinkedRack(
  workbench: Workbench,
  planner: Planner | null,
): { card: ReactNode; title?: Feature['title'] } {
  const [asked, setAsked] = useState(() => askedFor(window.location.hash)),
    [linked, setLinked] = useState<Linked | null>(null),
    [keeping, setKeeping] = useState(false);
  const catalog = useGear(!!linked?.table);
  const latest = useRef(workbench);
  latest.current = workbench;
  const ready = !!planner,
    isShown = !!linked && workbench.shown?.project === linked.project;

  useEffect(() => {
    const paste = () => setAsked(askedFor(window.location.hash));
    window.addEventListener('hashchange', paste);
    return () => window.removeEventListener('hashchange', paste);
  }, []);
  useEffect(() => {
    if (!ready || !asked) return;
    let current = true;
    find(asked)
      .then(async link => link && { ...link, ...(await backend().readLink({ code: link.code })) })
      .then(
        found => {
          if (!current) return;
          if (!found) {
            latest.current.notify({ text: 'There is no example of that name' });
            return withoutLink();
          }
          const { code, example, project, standIns, table } = found,
            about = example?.description ?? `A ${table ? 'desk' : 'rack'} from a link, to look at.`;
          latest.current.openSheet(null);
          latest.current.show({
            project,
            marks: [],
            name: example?.title ?? project.name,
            table: table ?? alone(project),
          });
          setLinked({ code, about, project, standIns, table });
        },
        (cause: unknown) => {
          if (!current) return;
          latest.current.notify({
            text: messageOf(cause),
            tone: 'code' in asked ? 'problem' : 'plain',
          });
          withoutLink();
        },
      );
    return () => {
      current = false;
    };
  }, [ready, asked]);
  // Framed once the card is there, so that the views leave its place free.
  useEffect(() => {
    if (isShown) latest.current.camera({ to: linked?.table ? 'desk' : 'rack' });
  }, [isShown]);
  // Whatever ends the look, the link is done with; a reload then shows one's own rack.
  const wasShown = useRef(false);
  useEffect(() => {
    if (wasShown.current && !isShown) {
      setLinked(null);
      setAsked(null);
      withoutLink();
    }
    wasShown.current = isShown;
  }, [isShown]);

  if (!linked || !isShown) return { card: null };
  const known =
    linked.table && catalog.length ? knownDesk(linked.table.desk, new Set(catalog.map(({ id }) => id))) : null;
  const keep = () => {
    setKeeping(true);
    const taking = linked.table
      ? planner!.keepLinkedDesk(linked.code, { ...linked.table, desk: known?.desk ?? linked.table.desk })
      : planner!.keepLinked(linked.code, linked.project.name);
    void taking.finally(() => setKeeping(false));
  };
  const blanks = linked.standIns.length;
  const missing =
    blanks === 1
      ? ' 1 module of it is not here and shows as a blank stand-in.'
      : blanks
        ? ` ${blanks} modules of it are not here and show as blank stand-ins.`
        : '';
  const unknown = known?.unknown.length
    ? ` This page does not know ${known.unknown.join(' or ')}: it is left out, with its cables.`
    : '';
  const about = `${linked.about}${missing}${unknown}`,
    name = workbench.shown!.name;
  return {
    title: { mark: 'Link', text: name, about },
    card: (
      <Ask title={name} text={about}>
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
