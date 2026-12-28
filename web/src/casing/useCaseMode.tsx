import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { CASE_MODE, type Action, type Feature, type RackInView, type Workbench } from '../workbench/api';
import {
  asBuilt,
  caseWithFormat,
  caseWithoutRow,
  caseWithRow,
  caseWords,
  heightWords,
  isOwn,
  makersFacts,
  entryOf,
  lockedOut,
  otherCase,
  recase,
  sameCase,
  shapeOf,
  sizedCase,
  sizeOf,
  widened,
} from '../model/caseChange';
import { CASES, DOEPFER_CASE, OWN_CASE } from '../model/libraryCases';
import type { CaseSize } from '../model/caseSizes';
import { CaseBar } from './CaseBar';
import { CaseHandles } from './CaseHandles';
import { draftOf, followSaved, isEdited, previewOf, type CaseDraft } from './draft';
import { createCaseFollower } from './places';
import { counted } from '../model/counted.ts';

const toDeskWords = (modules: number) => (modules ? `${counted(modules, 'module')} to the desk` : '');

/** The case as it is being chosen: begun when the mode opens, gone when it closes, and following what is saved meanwhile. */
function useCaseDraft(workbench: Workbench, rack: RackInView | null, open: boolean, onOpenOrClose: () => void) {
  const { openSheet } = workbench,
    project = rack?.project;
  const [draft, setDraft] = useState<CaseDraft | null>(null);
  useEffect(() => {
    onOpenOrClose();
    if (!open || !project) {
      setDraft(null);
      return;
    }
    if (workbench.refusesRebuild()) {
      openSheet(null);
      return;
    }
    workbench.focus(null);
    const fresh = draftOf(project.case),
      hp = workbench.wantedCaseHp;
    setDraft(hp ? { ...fresh, to: widened(fresh.to, hp) } : fresh);
  }, [open, rack?.document?.rack]);
  useEffect(
    () => setDraft(current => (current && project ? followSaved(current, project.case) : null)),
    [project?.case],
  );
  return [draft, setDraft] as const;
}

/**
 * The camera stays put while the side is dragged and frames every new size once: tried here, kept, taken back, or that of
 * another rack. A view that was hidden meanwhile has not heard of it, so each view remembers what it has framed. `shape`
 * is null while the side is dragged.
 */
function useFramedShape({ view, camera }: Workbench, open: boolean, shape: string | null) {
  const framed = useRef<Partial<Record<Workbench['view'], string>>>({});
  useEffect(() => {
    if (shape === null) return;
    const before = framed.current[view];
    framed.current[view] = shape;
    if (open || (before !== undefined && before !== shape)) camera({ to: 'rack' });
  }, [open, shape, view]);
}

/** Choosing the case and its size on the case itself. Nothing of it is saved before "Done". */
export function useCaseMode(workbench: Workbench): Feature {
  const { rack, sheet, openSheet, view } = workbench,
    project = rack?.project,
    open = !!rack && sheet === CASE_MODE;
  const [follower] = useState(createCaseFollower);
  /** The width before the drag that is going on. */
  const [draggedFromHp, setDraggedFromHp] = useState<number | null>(null);
  const [draft, setDraft] = useCaseDraft(workbench, rack, open, () => setDraggedFromHp(null));

  const preview = useMemo(
    () => (open && project && draft ? previewOf(project, draft, draggedFromHp) : null),
    [open, draft, project, draggedFromHp],
  );
  useLayoutEffect(() => {
    workbench.reshape(
      preview && {
        project: preview.project,
        marks: preview.marks,
        report: follower.report,
        resizing: draggedFromHp !== null,
      },
    );
  }, [preview]);

  const framed = draft?.to ?? project?.case;
  useFramedShape(workbench, open, draggedFromHp !== null || !framed ? null : shapeOf(framed));
  if (!rack || !project) return { actions: [] };

  const to = draft?.to,
    entry = to && entryOf(to),
    size = to && sizeOf(to);
  const reshape = (next: (draft: CaseDraft) => CaseDraft['to']) =>
    setDraft(current => current && { ...current, to: next(current) });
  const resize = (wanted: Partial<CaseSize>) =>
    reshape(({ from, to }) => {
      const now = sizeOf(to);
      return now ? sizedCase(to, { ...now, ...wanted }, from) : to;
    });

  const done = () => {
    if (!draft) return;
    const wanted = followSaved(draft, project.case).to;
    if (!isEdited(draft) || sameCase(project.case, wanted)) {
      openSheet(null);
      return;
    }
    const locked = lockedOut(project, wanted);
    if (locked.length) {
      workbench.notify({ text: `Unlock ${locked.join(', ')} before it goes to the desk`, tone: 'problem' });
      return;
    }
    const title = [caseWords(wanted), toDeskWords(recase(project, wanted).toDesk.length)].filter(Boolean).join(' · ');
    void rack
      .change(current => recase(current, wanted).project, undefined, { title })
      .then(saved => {
        if (saved) openSheet(null);
      });
  };

  const during = { during: CASE_MODE, group: 'Studio' } as const;
  const actions: Action[] = [
    {
      id: 'case.mode',
      title: 'Case…',
      words: 'size width hp rows base angle depth tilt doepfer lake folding skiff travel rack resize',
      group: 'Studio',
      when: () => !workbench.shown,
      run: () => openSheet(CASE_MODE),
    },
    { ...during, id: 'case.done', title: 'Done', keys: ['enter'], run: done },
    {
      ...during,
      id: 'case.view',
      title: 'Switch between 2D and 3D',
      keys: ['v'],
      run: () => workbench.setView(view === '2D' ? '3D' : '2D'),
    },
    {
      ...during,
      id: 'case.whole',
      title: 'Show the whole rack',
      keys: ['0'],
      run: () => workbench.camera({ to: 'rack' }),
    },
    {
      ...during,
      id: 'case.closer',
      title: 'Closer',
      keys: ['+', '='],
      repeats: true,
      run: () => workbench.camera({ to: 'closer' }),
    },
    {
      ...during,
      id: 'case.further',
      title: 'Further away',
      keys: ['-'],
      repeats: true,
      run: () => workbench.camera({ to: 'further' }),
    },
  ];
  if (!draft || !preview) return { actions };

  const cost = toDeskWords(preview.toDesk),
    own = [
      ...(entryOf(draft.from) ? [] : [draft.from.name]),
      ...(isOwn(draft.from) || isOwn(draft.to) ? [OWN_CASE] : []),
    ];
  const choose = (name: string) =>
    reshape(({ from, to }) => {
      if (name === OWN_CASE) return isOwn(to) ? to : from;
      const entry = CASES.find(candidate => candidate.name === name);
      if (!entry) return from;
      const chosen = entry === entryOf(from) ? from : otherCase(to, entry);
      // A maker's case asked for by name is as the maker builds it.
      return entry.builds1U ? chosen : asBuilt(chosen);
    });
  const shallow = draft.to.rows.some(row => row.format);
  return {
    actions,
    layer: (
      <>
        <CaseBar
          cases={[...own, ...CASES.map(({ name }) => name)]}
          chosen={isOwn(draft.to) ? OWN_CASE : (entryOf(draft.to)?.name ?? draft.to.name)}
          size={size}
          range={entry?.sizing.range}
          model={shallow ? heightWords(draft.to) : size && makersFacts(draft.to).model}
          like={DOEPFER_CASE.sizing.like(draft.to)}
          cost={cost}
          onCase={choose}
          onSize={resize}
          onDone={done}
          onBack={() => openSheet(null)}
        />
        {size && entry && (
          <CaseHandles
            follower={follower}
            value={draft.to}
            size={size}
            range={entry.sizing.range}
            dragging={draggedFromHp !== null}
            says={[`${size.hp} HP`, draggedFromHp !== null && cost].filter(Boolean).join(' · ')}
            onDrag={hp => {
              setDraggedFromHp(from => from ?? size.hp);
              if (hp !== size.hp) resize({ hp });
            }}
            onDrop={() => setDraggedFromHp(null)}
            onAddRow={(at, format) => reshape(({ from, to }) => caseWithRow(to, at, format, { earlier: from }))}
            onRemoveRow={id => reshape(({ to }) => caseWithoutRow(to, id))}
            onFormat={(id, format) => reshape(({ to }) => caseWithFormat(to, id, format))}
          />
        )}
      </>
    ),
  };
}
