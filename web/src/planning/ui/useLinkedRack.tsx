import { messageOf } from '../../loading/parts.ts';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { backend } from '../../backend';
import { useGear } from '../../client/gear';
import { deskTitle, devicesOn } from '../../model/desk/deskTitle';
import { knownDesk } from '../../model/desk/knownDesk';
import { deskOfOne } from '../../model/desk/ownDesk';
import { Ask, Button } from '../../design';
import { useAsked } from '../../share/link/useAsked';
import type { LinkedTable, Project } from '../../generated/contracts';
import type { Feature, Workbench } from '../../workbench/api';
import { RACK_ID } from '../model/workspace';
import { gearById } from '../store/deskFile';
import type { Planner } from '../usePlanner';

type Linked = {
  code: string;
  about: string;
  /** None for a desk without a rack. */
  project?: Project;
  standIns: string[];
  isDesk: boolean;
  table: LinkedTable;
};

/** A rack that came without a desk stands on one of its own: nothing of one's own is beside it. */
const alone = (project: Project): LinkedTable => ({ desk: deskOfOne(RACK_ID), racks: { [RACK_ID]: project } });

/** A rack that came as a link: it is shown to look at, and becomes one's own on asking. */
export function useLinkedRack(
  workbench: Workbench,
  planner: Planner | null,
): { card: ReactNode; title?: Feature['title'] } {
  const [asked, done] = useAsked(),
    code = asked && 'code' in asked ? asked.code : null;
  const [linked, setLinked] = useState<Linked | null>(null),
    [keeping, setKeeping] = useState(false);
  const catalog = useGear(!!linked?.isDesk);
  const latest = useRef(workbench);
  latest.current = workbench;
  const keepNow = useRef(() => {});
  const ready = !!planner,
    isShown = !!linked && workbench.shown?.visit?.table === linked.table;

  useEffect(() => {
    if (!ready || !code) return;
    let current = true;
    backend()
      .readLink({ code })
      .then(async found => {
        const { project, standIns } = found,
          isDesk = !!found.table,
          table = found.table ?? alone(project!),
          rack = table.desk.things.find(thing => thing.rack)?.rack ?? null,
          // A desk with a name goes by it, any other by the rack that is shown first.
          name = table.desk.name ?? project?.name ?? deskTitle({ devices: devicesOn(table.desk, await gearById()) });
        return { project, standIns, isDesk, table, rack, name };
      })
      .then(
        found => {
          if (!current) return;
          const { project, standIns, isDesk, table, rack, name } = found,
            about = `A ${isDesk ? 'desk' : 'rack'} from a link, to look at.`;
          latest.current.openSheet(null);
          latest.current.show({
            project,
            marks: [],
            name,
            visit: { table, rack, keep: () => keepNow.current() },
          });
          setLinked({ code, about, project, standIns, isDesk, table });
        },
        (cause: unknown) => {
          if (!current) return;
          latest.current.notify({
            text: messageOf(cause),
            tone: 'problem',
          });
          done();
        },
      );
    return () => {
      current = false;
    };
  }, [ready, code]);
  // Framed once the card is there, so that the views leave its place free.
  useEffect(() => {
    if (isShown) latest.current.camera({ to: linked?.isDesk ? 'desk' : 'rack' });
  }, [isShown]);
  // Whatever ends the look, the link is done with; a reload then shows one's own rack.
  const wasShown = useRef(false);
  useEffect(() => {
    if (wasShown.current && !isShown) {
      setLinked(null);
      done();
    }
    wasShown.current = isShown;
  }, [isShown]);

  if (!linked || !isShown) return { card: null };
  const known =
    linked.isDesk && catalog.length ? knownDesk(linked.table.desk, new Set(catalog.map(({ id }) => id))) : null;
  const keep = () => {
    if (keeping) return;
    setKeeping(true);
    const taking = linked.isDesk
      ? planner!.keepLinkedDesk(linked.code, { ...linked.table, desk: known?.desk ?? linked.table.desk })
      : planner!.keepLinked(linked.code, linked.project!.name);
    void taking.finally(() => setKeeping(false));
  };
  keepNow.current = keep;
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
