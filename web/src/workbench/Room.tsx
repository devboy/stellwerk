import type { HeldOffer } from '../model/leads';
import { pinsInView } from '../model/desk/wiring';
import { NOTHING_PATCHED } from '../model/patched';
import { useEffect, useMemo, useState, type MouseEvent } from 'react';
import { Rack2D } from '../rack2d/Rack2D';
import { Rack3DLayer } from '../view3d/Rack3DLayer';
import { ErrorBoundary } from '../views/ErrorBoundary';
import { focusOf, FocusSheet } from '../views/focus/FocusSheet';
import type { OpenMenu } from '../views/openMenu';
import { unheard, type SceneSlots } from '../views/scene';
import { useDefinitionEditor } from '../catalog/useDefinitionEditor';
import type { useProject } from '../client/useProject';
import { gather } from './actions';
import type { Action } from './api';
import { CableMenu } from './CableMenu';
import { coreActions } from './coreActions';
import { EdgeHolder } from './EdgeHolder';
import { useFeatures } from './useFeatures';
import { OpenSheet } from './OpenSheet';
import { fileActions } from './fileActions';
import { FirstSteps } from './FirstSteps';
import { Hints } from './Hints';
import { useTestHook } from './testHook';
import { sheetRules } from './sheets';
import { ProjectBar, type SaveState } from './ProjectBar';
import { useKeys } from './useKeys';
import { LargeSheets } from './LargeSheets';
import { NoticePlace } from './NoticePlace';
import { useDragTip } from './DragTip';
import { TagLine } from './TagLine';
import { useWorkbench } from './useWorkbench';
import { visitActions, whileVisiting } from './visiting';
import { ViewBar } from './ViewBar';
import { ZoomControl } from './ZoomControl';
import './workbench.css';
import { PhoneBar } from './PhoneBar';
import { Welcome } from '../welcome/Welcome';
import { useWelcomePending } from '../welcome/useWelcome';
import { rackSummary, spokenState } from './spoken';
import { useFirstSteps } from './useFirstSteps';

/** A button pressed with the mouse gives the keyboard back, so that Enter and the arrows go on meaning what they meant. */
function giveKeyboardBack(event: MouseEvent) {
  const button = event.target instanceof Element && event.target.closest('button');
  if (event.detail > 0 && button && button === window.document.activeElement && !button.closest('.large-sheets'))
    button.blur();
}

/** The rack with everything around it. It fills the window; whatever else there is lies over it and never resizes it. */
export function Room({ store }: { store: ReturnType<typeof useProject> }) {
  const { busy, needsReload, hasRecovery, saveState } = store;
  const view = useWorkbench(store),
    { workbench, scene } = view;
  // While a module in focus lies over an open sheet, the studio looks as if none was open.
  const { frontSheet: sheet, openSheet, notify, hand } = workbench,
    aside = workbench.sheet !== sheet;
  /** Keeps what a waiting sheet has on screen as it was, out of sight. */
  const waiting = { display: aside ? 'none' : 'contents' };
  const editor = useDefinitionEditor();
  const [caseDirty, setCaseDirty] = useState(false);

  const features = useFeatures(workbench, view),
    alone = features.find(({ exclusive }) => exclusive);
  const files = fileActions(workbench),
    visit = workbench.shown?.visit,
    /** Each menu and key is about what is in the picture. */
    offered = (actions: readonly Action[]) =>
      visit
        ? [...visitActions(visit.keep, () => workbench.show(null)), ...whileVisiting(actions, workbench.refuse)]
        : [...actions],
    actions = offered(gather([...view.desk.actions, ...coreActions(workbench), ...files], features, sheet)),
    // The zoom control works on the picture, also while a sheet has the keys.
    pictureActions = offered(gather([...view.desk.actions, ...coreActions(workbench)], [], null));
  const { display } = view,
    { lookOnly } = display;
  const steps = useFirstSteps(workbench, display.sounds, scene?.cameraRequest);
  // One help at a time: the first steps wait for the welcome to be answered.
  const welcoming = useWelcomePending();
  const guide = steps.lesson && !welcoming && !workbench.focusedId && !workbench.shown && (
    <FirstSteps
      lesson={steps.lesson}
      view={workbench.view}
      did={steps.did}
      calmer={display.movesAgainstWish ? () => display.setAnimations(false) : null}
      turnSoundOn={() => display.setSounds(true)}
    />
  );
  const labels = useKeys(actions);
  const run = (id: string) =>
    features
      .flatMap(feature => feature.actions)
      .find(action => action.id === id)
      ?.run();
  useTestHook(workbench, scene?.menuCableId ?? null, actions, busy);

  /** The rack that is written and spoken about, as it is drawn; none without one in view. */
  const shown = scene?.rack?.project,
    focused = focusOf(workbench),
    menuCableId = scene?.menuCableId ?? null;
  const { show: onDragInstead, tip } = useDragTip(hand.kind === 'empty' && !workbench.focusedId && !sheet);
  const menuCables = scene && menuCableId ? [...scene.selectedCableIds] : [];
  const rackMenu: OpenMenu | null =
    menuCables.length && workbench.rack
      ? {
          of: menuCables.join(),
          beside: { on: 'cable', id: menuCables.at(-1)! },
          holdsPointer: true,
          content: (
            <CableMenu
              key={menuCables.join()}
              workbench={workbench}
              rack={workbench.rack}
              cableIds={menuCables}
              field={view.menuField}
            />
          ),
        }
      : null;
  const slots: SceneSlots = {
    menu: rackMenu ?? view.desk.menu(workbench),
    focusSheet:
      focused && hand.kind !== 'modules'
        ? place => <FocusSheet key={focused.instance.id} workbench={workbench} {...focused} place={place} />
        : null,
    plus: lookOnly || alone ? null : view.desk.plus,
  };
  const parts = scene && {
    ...scene,
    ...slots,
    onDragInstead,
    cableFact: features.find(({ cableFact }) => cableFact)?.cableFact,
  };
  const { box } = view;
  const taken: HeldOffer | null =
    hand.kind !== 'cable'
      ? null
      : hand.cable.kind === 'replug'
        ? { color: '', lead: 'patch' }
        : { color: hand.cable.color, lead: hand.cable.lead ?? 'patch' };
  const clips = useMemo(() => pinsInView(shown ?? NOTHING_PATCHED, parts?.desk), [shown, parts?.desk]);
  const state: SaveState | null = needsReload
    ? { text: 'Reload needed', problem: true }
    : hasRecovery
      ? { text: 'Unsaved change', problem: true }
      : saveState === 'saving'
        ? { text: 'Saving' }
        : saveState === 'rejected'
          ? { text: 'Not saved', problem: true }
          : null;

  useEffect(() => {
    if (view.display.flatForSpeed)
      notify({
        text: '3D is slow on this computer. You are in 2D.',
        action: { label: 'Try 3D anyway', run: () => workbench.setView('3D') },
        stays: true,
        uninvited: true,
      });
  }, [view.display.flatForSpeed]);

  const unavailable = () => {
    const needs = features.find(({ needs3D }) => needs3D)?.needs3D;
    if (needs) openSheet(null);
    workbench.setView('2D');
    notify({
      text: needs
        ? `This browser can't show 3D, so there is no ${needs}`
        : "This browser can't show 3D, so here is the flat view",
    });
  };

  return (
    <div
      className="studio"
      onClick={giveKeyboardBack}
      data-key-labels={labels || undefined}
      data-exclusive={alone ? '' : undefined}
      data-sheet={sheet ?? undefined}
      data-covered={sheetRules(sheet).covers ? '' : undefined}
      data-look-only={lookOnly ? '' : undefined}
    >
      <main className="rack-surface" aria-label={parts && !shown ? 'Desk' : 'Rack'} aria-describedby="rack-summary">
        {parts && (
          <ErrorBoundary subject={workbench.view}>
            <Rack3DLayer
              {...parts}
              visible={workbench.view === '3D'}
              sharpness={view.display.sharpness}
              performanceMeter={view.display.meter}
              onUnavailable={unavailable}
            >
              {/* Both views are there while one folds into the other; only the one asked for says where the case is. */}
              <Rack2D {...parts} asked={workbench.view === '2D'} rack={unheard(parts.rack, workbench.view === '2D')} />
            </Rack3DLayer>
          </ErrorBoundary>
        )}
        <p id="rack-summary" className="k-unseen">
          {shown && rackSummary(shown, workbench.shown?.told)}
        </p>
        <p className="k-unseen" role="status">
          {view.desk.spoken ?? (shown && spokenState(shown, workbench))}
        </p>
      </main>
      {lookOnly ? (
        <PhoneBar workbench={workbench} desk={view.desk.bar} features={features} />
      ) : (
        !alone && (
          <>
            <ProjectBar
              workbench={workbench}
              desk={view.desk.bar}
              title={features.find(({ title }) => title)?.title}
              namingDesk={features.find(({ namingDesk }) => namingDesk)?.namingDesk}
              state={state}
              sign={features.find(({ sign }) => sign)?.sign}
              actions={offered([...view.desk.actions, ...features.flatMap(feature => feature.actions), ...files])}
            />
            <ViewBar workbench={workbench} />
            {/* The flat view has no holder of its own in the picture, from the first frame on the way there. */}
            {parts &&
              !workbench.bare &&
              !workbench.shown &&
              (workbench.view === '2D' || !view.holderSeen) &&
              !workbench.focusedId &&
              !sheet && (
                <EdgeHolder
                  covers={workbench.view === '2D' && !!parts.desk}
                  color={view.color}
                  taken={taken}
                  clips={clips}
                  onTake={parts.onTakeLoose}
                  onPutBack={workbench.putBack}
                />
              )}
            {(sheet === null || hand.kind !== 'empty') && (
              <Hints workbench={workbench} actions={actions} shown={shown} guide={guide} desk={view.desk} />
            )}
            {tip}
            {workbench.tagFilter.cables && <TagLine workbench={workbench} between={view.desk.patch} />}
            {box && (
              <div
                className="selection-box"
                style={{ left: box.left, top: box.top, width: box.right - box.left, height: box.bottom - box.top }}
              />
            )}
            <div style={waiting}>
              <OpenSheet workbench={workbench} view={view} shown={shown} features={features} files={files} />
            </div>
          </>
        )
      )}
      {/* Looking is all that is done with it, so it is there where nothing else is. */}
      {workbench.view === '2D' && !workbench.focusedId && (lookOnly || !alone) && (
        <ZoomControl actions={pictureActions} />
      )}
      <Welcome
        lookOnly={lookOnly}
        sheet={workbench.sheet}
        looking={!!workbench.shown}
        ready={features.some(feature => feature.actions.some(action => action.id === 'planning.new'))}
        run={run}
        openSheet={openSheet}
      />
      {/* A phone has its bar and nothing else over the picture. */}
      {!lookOnly && (
        <div style={waiting}>
          {features.map(
            (feature, index) =>
              (!alone || feature === alone) &&
              feature.layer && <ErrorBoundary key={index}>{feature.layer}</ErrorBoundary>,
          )}
        </div>
      )}

      <LargeSheets workbench={workbench} store={store} editor={editor} onCaseDirty={setCaseDirty} />
      <NoticePlace store={store} view={view} workbench={workbench} />
      {(caseDirty || editor.dirty) && sheet === null && (
        <p className="drafts k-ui k-small">Unsaved work in the {caseDirty ? 'case settings' : 'library'}</p>
      )}
    </div>
  );
}
