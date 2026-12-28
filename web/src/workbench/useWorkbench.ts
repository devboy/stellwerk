import { jackOf } from '../views/rackGesture';
import { useEffect, useMemo, useRef, useState } from 'react';
import { studioGate } from '../view3d/studioGate';
import { isOffered } from '../model/offeredRows';
import { lockModules } from '../model/commands';
import type { FoundModules } from '../views/scene';
import { cableIds, NOTHING, oneCable, oneModule } from '../model/selection';
import { rackNameOf, useRackName } from '../client/rackNames';
import { askGear } from '../client/gear';
import type { Elsewhere } from '../client/desk/racks';
import { elsewhereNotice } from './elsewhereNotice';
import { NOTHING_PATCHED } from '../model/patched';
import { useProject } from '../client/useProject';
import { CASE_MODE, type Locked, type Wiring, type Workbench } from './api';
import type { WorkbenchInside } from './coreActions';
import { useDisplay } from './useDisplay';
import { useSelection } from './useSelection';
import { useSheets } from './useSheets';
import { useShowing } from './useShowing';
import { useViewReports } from './useViewReports';
import { sceneState } from './sceneState';
import { useEditing } from './useEditing';
import { useRackInView } from './rackInView';
import { useHand } from './useHand';
import { useNotices } from './useNotices';
import { useTagFilter } from './useTagFilter';
import { useTagging } from './useTagging';
import { useTurning } from './useTurning';
import { stepBack } from './back';
import { handMoves } from './handSteps';
import { useLit } from './useLit';
import { useDesk } from '../desk/useDesk';
import { deskTitle } from '../model/desk/deskTitle';
import { bareDesk, useLookedAtDesk } from '../desk/useLookedAtDesk';
import { visitBar } from '../desk/visitBar';
import { taggedTogether } from '../model/desk/cableTags';
import { deskPatch, otherRackOf } from '../model/desk/wiring';

/** Holds together what the studio is about: the open project, the hand, the selection, the camera and what is open above the rack. */
export function useWorkbench(store: ReturnType<typeof useProject>) {
  const { load, document } = store;
  const saved = store.project;
  /** The rack in view, by the id of its document, once it has been read. */
  const rackId = saved ? store.inView.rack : null;
  const rackName = useRackName(rackId ?? '');
  const { notice, notify, dismiss } = useNotices();
  // What was said before an undo or redo no longer holds after it.
  const { lastChange } = store;
  useEffect(() => {
    if (lastChange && lastChange.how !== 'done') dismiss();
  }, [lastChange?.serial]);
  const [locked, setLocked] = useState<Locked | null>(null);
  const [pluggedIn, setPluggedIn] = useState<string | null>(null);
  const showing = useShowing(),
    { shown, casing, camera } = showing,
    reports = useViewReports();
  const display = useDisplay(),
    { view, cablesShown, animations } = display;
  const selected = useSelection(saved),
    { selection, part, select, box, menuField, editMenu } = selected;
  const [followed, setFollowed] = useState<string | null>(null);
  const editing = useEditing(store, {
      shown,
      stopShowing: () => showing.show(null),
      locked,
      notify,
      dismiss,
      elsewhere: place => void sayElsewhere(place),
    }),
    { canChange, change, carryOut, refuse, refuseLocked } = editing;
  const hand = useHand({
    project: saved,
    canChange,
    change,
    carryOut,
    notify,
    refuse,
    keepsModules: refuseLocked,
    unlock: id => void change(current => lockModules(current, [id], false)),
    onPlugged(cableId) {
      dismiss();
      select(oneCable(cableId));
    },
    onPlaced: (ids, leader) => select({ kind: 'modules', ids, primary: leader }),
  });
  // A case that opens rows for what is in the hand, or closes them again, has to be seen as a whole.
  const offering = !!hand.shown?.case.rows.some(row => isOffered(row.id));
  const offered = useRef(offering);
  useEffect(() => {
    if (offered.current !== offering) camera({ to: 'rack' });
    offered.current = offering;
  }, [offering]);
  const turning = useTurning(shown ? shown.project : (casing?.project ?? hand.shown), carryOut);
  const project = turning.shown;
  const { sheet, frontSheet, openSheet, focusedId, focus, setFocused } = useSheets({
    project,
    hasRack: !!saved,
    carriesModules: hand.hand.kind === 'modules',
    putBack: hand.putBack,
    select,
    onChange: showing.clear,
  });
  const lookedAt = useLookedAtDesk(shown?.visit);
  const [moduleFile, setModuleFile] = useState<File | null>(null);
  // It is looked into once: the library opens without it the next time.
  useEffect(() => {
    if (sheet !== 'library:import') setModuleFile(null);
  }, [sheet]);
  const ownDesk = useDesk({
    store,
    rack: rackId,
    hand,
    selected,
    sheet: frontSheet,
    openSheet,
    focusedId,
    lookOnly: display.lookOnly || !!shown || !!casing,
    camera,
    asked: showing.cameraRequest,
    notify,
    carryOut,
    changeDesk: editing.changeDesk,
    canChange,
    in3D: view === '3D',
    takeCableHere: chosen => takeCableHere(chosen),
  });
  // What is only looked at takes the place of one's own desk.
  const visit = shown?.visit;
  /** A rack that is only looked at, over a desk without one, is shown by itself: the cables there are not its own. */
  const byItself = store.inView.rack === null && !!shown?.project;
  const desk = visit
    ? {
        ...ownDesk,
        scene: lookedAt.scene ?? ownDesk.scene,
        coming: !lookedAt.scene,
        bar: visitBar(visit, lookedAt.gear, {
          take(rack) {
            select(NOTHING);
            setFocused(null);
            showing.show({ ...shown, project: visit.table.racks[rack]!, visit: { ...visit, rack } });
          },
          camera,
          keepFirst: refuse,
        }),
        // The rest is about things of one's own that are not in the picture.
        actions: ownDesk.actions.filter(({ id }) => id === 'desk.frame' || id === 'desk.put.open'),
      }
    : shown?.bare
      ? { ...ownDesk, scene: bareDesk(ownDesk.scene?.id ?? ''), coming: false }
      : byItself
        ? { ...ownDesk, scene: null, coming: false }
        : ownDesk;
  const table = desk.scene;
  /** No rack stands on the desk in view, which then goes by what does. */
  const alone = store.inView.rack === null,
    devices = desk.bar.gear.map(({ name }) => name),
    // Nothing of one's own is named while a new desk is chosen, or somebody else's is looked at.
    namedDesk = (visit ? visit.table.desk.name : shown?.bare ? undefined : store.desk?.desk.name) ?? null,
    deskName = visit
      ? visit.rack === null
        ? shown!.name
        : namedDesk
      : (namedDesk ?? (alone ? deskTitle({ devices }) : null));
  const rack = useRackInView({
    id: rackId,
    document,
    project: saved,
    around: desk.around,
    change: editing.changeRack,
    past: store.past,
    future: store.future,
    modulesLocked: !!refuseLocked,
  });
  const wiring = useMemo((): Wiring => {
    const own = saved ?? NOTHING_PATCHED;
    return {
      project: table ? deskPatch(own, table) : own,
      rackOf: id => (table ? otherRackOf(table, id) : undefined),
    };
  }, [saved, table?.things, table?.cables, table?.tags, table?.atHand]);
  /** A sheet waits under the focus, and what it shows with it. */
  const aside = sheet !== frontSheet;
  const lost = view === '3D' && !reports.rackInView;
  const tagged = useMemo(() => {
    if (!table) return project;
    return taggedTogether(project ?? NOTHING_PATCHED, table);
  }, [project, table?.cables, table?.tags]);
  const tagging = useTagging(carryOut, editing.changeTags),
    tagFilter = useTagFilter(tagged);
  // The menu stands at the cable chosen last.
  const menuCableId = hand.hand.kind !== 'empty' || shown ? null : (cableIds(selection).at(-1) ?? null);
  /** What the hand holds, on the desk or in the rack. */
  const carried: Workbench['hand'] = desk.held ? { kind: 'thing', thing: desk.held.thing } : hand.hand;

  const takeCable: Workbench['takeCable'] = from => {
    // A module stays selected, so that the keyboard goes on from there.
    if (selection.kind !== 'modules') select(NOTHING);
    hand.takeCable({ color: hand.color }, from);
  };
  const takeCableHere: Workbench['takeCableHere'] = chosen => {
    const target = reports.pointed()?.target,
      jack = target && jackOf(target),
      end = target?.on === 'desk' ? desk.endAt(target.at) : null,
      from = jack ? { rack: jack } : end ? { desk: end } : chosen;
    if (from && 'desk' in from) desk.takeCable(from.desk);
    else takeCable(from?.rack);
  };
  const fromHand = (work: () => void) => {
    if (desk.held) desk.putBack();
    // A cable that is being saved is made, though the hand still shows it: Undo waits its turn and takes that back.
    else if (hand.hand.kind === 'empty' || hand.saving()) work();
    else hand.putBack();
  };
  /** Says where the last change was made, with the way there; going there takes nothing back. */
  const sayElsewhere = async (place: Elsewhere) => {
    // Without the list of gear a device is called by its id.
    const list = 'desk' in place && place.desk.things.some(thing => thing.gear) ? await askGear().catch(() => []) : [],
      gear = new Map(list.map(device => [device.id, device]));
    const goThere = () => {
      openSheet(null);
      const there = 'rack' in place ? workbench.openDocument(place.document) : workbench.openDesk(place.desk.id);
      void there.then(done => done && camera({ to: 'rack' in place ? 'rack' : 'desk' }));
    };
    notify(elsewhereNotice(place, rackNameOf, gear, goThere));
  };
  /** Nothing that was about the rack in view goes along to another one. */
  const leaveRack = () => {
    hand.putBack();
    select(NOTHING);
    setFocused(null);
    showing.show(null);
  };
  const back = () => {
    if (desk.back()) return;
    stepBack({
      sheet: frontSheet,
      hand,
      showing: aside ? { shown: null, show: showing.show } : showing,
      focusedId,
      selection,
      tagFilter,
      lost,
      openSheet,
      focus,
      select,
      camera,
    });
  };
  const { aimAt, nudge, nextFit } = handMoves(hand, project, camera, notify);

  const workbench: WorkbenchInside = {
    rack,
    deskName,
    namedDesk,
    bare: alone && !visit && !devices.length,
    wiring,
    carryOut,
    canChange,
    shown,
    refuse,
    reshape: showing.reshape,
    widenCase(hp) {
      openSheet(CASE_MODE);
      showing.wantCaseHp(hp);
    },
    wantedCaseHp: showing.wantedCaseHp,
    rackForDesk: ownDesk.rackForDesk,
    refusesRebuild() {
      if (!canChange) refuse();
      else if (refuseLocked) refuseLocked();
      else return false;
      return true;
    },
    show(next) {
      hand.putBack();
      showing.show(next);
    },
    undo: () => fromHand(editing.undo),
    nextStep: store.nextStep,
    undoStep(step) {
      let undone = Promise.resolve(false);
      fromHand(() => void (undone = editing.undoStep(step)));
      return undone;
    },
    redo: () => fromHand(editing.redo),
    deletedRacks: store.deletedRacks,
    broughtBack: store.broughtBack,
    deletedElsewhere: store.deletedElsewhere,
    deleteDesk: store.deleteDesk,
    renameDesk: (id, name) =>
      // The one in view takes it like any change, also before it is kept.
      id === store.inView.desk
        ? editing.carryOut({ name: 'rename_desk', params: { name } })
        : store.renameDesk(id, name),
    deskId: ownDesk.scene && !shown ? (store.desk?.desk.id ?? null) : null,
    reload: load,
    patchName: shown?.name ?? pluggedIn ?? deskName ?? rackName,
    desk: store.desk?.revision ? ownDesk.desk : null,
    putNextRackOnDesk: wanted => desk.choice.askForRack(wanted),
    moduleFile,
    openModuleFile(file) {
      setModuleFile(file);
      openSheet('library:import');
    },
    changeTogether: step => editing.changeDesk(operations => operations.changeTogether(step)),
    changeCables: (rack, ops, title) =>
      editing.changeDesk(operations =>
        rack ? operations.changeBoth(rack, ops, title) : operations.changeDesk(ops, title),
      ),
    openDocument(next) {
      leaveRack();
      return editing.open(next);
    },
    openDesk(next) {
      leaveRack();
      return editing.openDesk(next);
    },
    hand: carried,
    pulledOfDesk: !!table?.cableInHand?.cable,
    turning,
    takeCable,
    takeCableHere,
    pullPlug: hand.pullPlug,
    takeModules: hand.takeModules,
    takeNewModule: (definition, variant) => {
      select(NOTHING);
      hand.takeNew(definition, variant);
    },
    aim: hand.aim,
    plugIn: (jack, again = false) => void (desk.plugRack(jack) || hand.plugIn(jack, again)),
    putDown: () => void hand.putDown(),
    putBack() {
      desk.putBack();
      hand.putBack();
    },
    takeCopy: like => hand.takeCable(like),
    copyModules: hand.takeCopies,
    turnHand: hand.turn,
    nudge,
    nextFit,
    aimAt,
    placeExactly(ids, leader) {
      hand.takeModules(ids, leader);
      openSheet('place');
    },
    selection,
    part,
    select,
    pointed: reports.pointed,
    onPointed: reports.onPointed,
    showCables: showing.showCables,
    light: showing.light,
    cablesShown,
    setCablesShown: display.setCablesShown,
    tags: { ...tagging, project: tagged ?? NOTHING_PATCHED },
    tagFilter,
    view,
    setView: display.setView,
    camera(request) {
      // Asking to see other modules leaves the one in focus.
      if (request.to === 'modules' && request.instanceIds.some(id => id !== focusedId)) setFocused(null);
      camera(request);
    },
    focusedId,
    focus,
    sheet,
    frontSheet,
    openSheet,
    notify,
    animations,
    scene3D: reports.scene3D,
    borrowStudio: studioGate.borrow,
    menuCableId,
    deskCableId: desk.menuCableId,
    followed,
    back,
    lost,
    showFound: next => showing.showFound(next, project),
    editMenu,
    color(next) {
      hand.chooseColor(next);
    },
    goTo(instanceId, portId, cableId) {
      setFollowed(cableId);
      setFocused(instanceId);
      select(oneModule(instanceId), { instanceId, kind: 'port', id: portId });
    },
  };

  // A search says once more that it lists nothing when it goes, so what it shows only counts while it is open.
  const found = sheet === 'modules' ? (showing.found ?? NOTHING_FOUND) : null;
  const { lit, highlighted } = useLit({
    saved,
    hand: hand.hand.kind,
    showing,
    sheet: frontSheet,
    aside,
    selection,
    part,
    focused: !!focusedId,
    cablesShown,
    tagged: tagFilter.cables,
  });
  const { faceplateOpacity, showRulers, studioEnvironment } = display;
  const presentation = useMemo(() => ({ faceplateOpacity, cables: cablesShown }), [faceplateOpacity, cablesShown]);

  /** Null while there is nothing to draw. */
  const scene =
    project || desk.scene
      ? sceneState({
          rack: rackId,
          project,
          shown,
          casing,
          hand,
          selected,
          reports,
          takeCable,
          openSheet,
          focus,
          sheet: frontSheet,
          focusedId,
          menuCableId,
          lookOnly: display.lookOnly,
          turning,
          turns: canChange && !shown,
          highlightedCables: highlighted,
          lit,
          found,
          cameraRequest: showing.cameraRequest,
          presentation,
          studioEnvironment,
          showRulers,
          animations,
          desk,
        })
      : null;

  return {
    workbench,
    scene,
    desk,
    box,
    notice,
    dismissNotice: dismiss,
    menuField,
    color: hand.color,
    holderSeen: view === '3D' && reports.holderSeen,
    setLocked,
    setPluggedIn,
    display,
  };
}

const NOTHING_FOUND: FoundModules = {
  instances: [],
  chosen: -1,
  drawn: () => undefined,
  choose() {},
  take() {},
  close() {},
};
