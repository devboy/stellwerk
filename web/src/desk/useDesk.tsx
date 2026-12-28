/**
 * The desk in the studio: it joins what stands there, what is chosen and held, what a click and the keys do, and what
 * both views get of it. The documents themselves are the client's.
 */
import { isPin } from '../model/leads.ts';
import { useEffect, useMemo, useRef, useState } from 'react';
import type { useProject } from '../client/useProject';
import { SPEAKERS, type DeskEnd, type DeskOp, type Holder, type Project } from '../generated/contracts.ts';
import type { Around } from '../model/desk/around.ts';
import { endName, portAt, SPEAKER_JACKS } from '../model/desk/cables.ts';
import { gearControls, gearPorts } from '../hardware/gearFace.ts';
import { deskUnder } from '../model/desk/deskSize.ts';
import { middleOf, rectAround, type Point } from '../model/desk/outline.ts';
import { freePlace } from '../model/desk/freePlace.ts';
import { nextPlace } from '../model/desk/nextPlace.ts';
import { plusPlace } from '../model/desk/plusPlace.ts';
import { ownDeskId } from '../model/desk/ownDesk.ts';
import { deskInSight } from '../model/desk/inSight.ts';
import { positioningOf } from '../model/knobPosition.ts';
import { useRackName } from '../client/rackNames.ts';
import { RACK_ID } from '../planning/model/workspace.ts';
import { studioId } from '../model/desk/decor.ts';
import { type DeskScene, type DeskTarget } from '../views/desk.ts';
import { pointedDeskEnd } from '../views/deskJacks.ts';
import type { OpenMenu } from '../views/openMenu.ts';
import type { CameraRequest, SceneProps } from '../views/scene.ts';
import type { Workbench } from '../workbench/api.ts';
import type { HandControl } from '../workbench/useHand.ts';
import { useLookingAround } from '../workbench/useLookingAround.ts';
import type { useSelection } from '../workbench/useSelection.ts';
import { deskChanges } from './changes.ts';
import { meaningOfClick } from './clicks.ts';
import { barChoice, type NamedThing } from './barChoice.ts';
import { deskActions } from './deskActions.ts';
import { DeskPlus } from './DeskChoice.tsx';
import type { BarThings } from './DeskBar.tsx';
import { landing, type Asked } from './landing.ts';
import type { Action } from '../workbench/api.ts';
import {
  arrangement,
  givingWay,
  HOLDER,
  holderChange,
  standFor,
  STUDIO_KINDS,
  studioStanding,
} from '../model/desk/studio.ts';
import type { HolderWay } from './DeskMenu.tsx';
import { STUDIO_NAMES, STUDIO_SIZE, type StudioDecor } from '../model/desk/decor.ts';
import { openDeskMenu } from './openDeskMenu.tsx';
import { deskDoings } from './doings.ts';
import { absent, inSteps, obstaclesOf, outlinesOf, type Standing } from '../model/desk/layout.ts';
import { patchLines } from './patchList.ts';
import { cableViews, thingViews } from './sceneViews.ts';
import { spokenDesk } from './spoken.ts';
import { aThing } from '../model/desk/thingWords.ts';
import { useChosen } from './useChosen.ts';
import { useDeskCable } from './useDeskCable.ts';
import { useDeskState } from './useDeskState.ts';
import { useOwnRacks } from './useOwnRacks.ts';
import { useGearTurning } from './useGearTurning.ts';
import { changePreference } from '../client/preferences.ts';
import { RECENT, RECENT_GEAR } from './words.ts';
import { useSpeakerStep } from './useSpeakerStep.ts';
import { useThingHand } from './useThingHand.ts';

/** The sheet with what can be put on the desk. */
export const DESK_CHOICE = 'desk.put';

type Store = ReturnType<typeof useProject>;
const NOTHING_OF_THE_STUDIO: DeskScene['studio'] = [];

type Options = {
  store: Store;
  /** The id of the rack in view, or null. */
  rack: string | null;
  hand: HandControl;
  selected: ReturnType<typeof useSelection>;
  sheet: string | null;
  openSheet: Workbench['openSheet'];
  focusedId: string | null;
  /** The rack is only looked at: on a phone, as another state, or while its case is made. */
  lookOnly: boolean;
  camera: Workbench['camera'];
  /** What the camera was last asked for. */
  asked: CameraRequest | undefined;
  notify: Workbench['notify'];
  carryOut: Workbench['carryOut'];
  takeCableHere: Workbench['takeCableHere'];
  /** False also while another rack is being opened. */
  canChange: boolean;
  in3D: boolean;
  changeDesk(
    work: (operations: Pick<Store, 'changeDesk' | 'changeBoth' | 'changeTogether'>) => Promise<boolean>,
  ): Promise<boolean>;
};

export function useDesk(options: Options) {
  const { store, rack, hand, selected, sheet, openSheet, focusedId, lookOnly, camera, notify, changeDesk } = options;
  const project = store.project,
    kept = store.desk?.desk ?? null,
    rackName = useRackName(rack ?? '');
  const say = (text: string) => notify({ text });
  const change = (ops: DeskOp[], title: string) => changeDesk(operations => operations.changeDesk(ops, title));

  const { chosen, choose, chooseComing } = useChosen(selected, rack);
  const choosing = sheet === DESK_CHOICE || sheet === 'search';
  const own = useOwnRacks(sheet === DESK_CHOICE || !!kept?.things.some(thing => thing.rack && thing.rack !== rack)),
    desk = useMemo(() => kept && deskInSight(kept, own.deleted, rack), [kept, own.deleted, rack]),
    away = useMemo(() => (kept ? absent(kept.things, rack, own.deleted) : []), [kept, own.deleted, rack]);
  const state = useDeskState(
    desk,
    own.racks,
    away,
    own.gone,
    store.otherRacks,
    rack,
    project,
    rackName,
    choosing,
    sheet === DESK_CHOICE,
  );
  const { things, standing, parts, gear, atHand, kept: keptPlaces } = state;
  const cables = useMemo(() => desk?.cables ?? [], [desk?.cables]),
    tags = useMemo(() => desk?.tags ?? [], [desk?.tags]);
  const studio = useMemo(
    () => studioStanding(standing, desk?.studio ?? [], desk?.holder),
    [standing, desk?.studio, desk?.holder],
  );
  /** What can be taken in hand. */
  const handled = useMemo(() => [...standing, ...studio], [standing, studio]);
  const makeWay = (after: readonly Standing[]) => givingWay(studio, after, desk?.holder);
  const holder = studio.find(item => item.studio === HOLDER);
  const putUp = (next: Holder, title: string) => {
    thingHand.putBack();
    void change(holderChange(standing, desk?.studio ?? [], next), title);
  };
  /** The ways the holder can be put up that it is not now. */
  const holderWays: HolderWay[] = !holder
    ? []
    : holder.hung
      ? [
          {
            id: 'side',
            label: 'Other side',
            title: 'Hang the cable holder on the other side',
            run: () => putUp(desk?.holder?.right ? {} : { right: true }, 'Hung the cable holder on the other side'),
          },
          {
            id: 'stand',
            label: 'Stand on the desk',
            title: 'Stand the cable holder on the desk',
            run() {
              const place = standFor(standing, studio);
              if (!place) return say('There is no room left on the desk');
              putUp({ stand: place }, 'Stood the cable holder on the desk');
            },
          },
        ]
      : holder.placed && standing.find(item => item.thing.rack)?.hangs !== false
        ? [
            {
              id: 'hang',
              label: 'Hang on the rack',
              title: 'Hang the cable holder on the rack',
              run: () => putUp({}, 'Hung the cable holder on the rack'),
            },
          ]
        : [];
  const changes = deskChanges({ change, standing, keptPlaces, makeWay, cables, say });
  const thingHand = useThingHand(handled, keptPlaces, makeWay, change, say);
  useEffect(() => thingHand.putBack(), [rack]);
  const cable = useDeskCable({
    hand,
    project,
    parts,
    cables,
    atHand,
    carryOut: options.carryOut,
    notify: say,
    // As in the rack, the cable just plugged in is the one that is chosen.
    onPlugged: id => choose({ on: 'cable', cable: id }),
  });
  const deviceAt = (id: string) => {
    const thing = things.find(item => item.id === id),
      device = thing?.gear ? gear.get(thing.gear) : undefined;
    return device ? { gear: device, values: thing!.values ?? {} } : null;
  };
  const turning = useGearTurning(deviceAt, options.carryOut);
  /** The device the pointer has come to with a cable. */
  const [pointed, setPointed] = useState<string | null>(null),
    [hovered, setHovered] = useState<string | null>(null);
  // The camera shows the whole desk while that is what it was last asked for, and nobody has moved it since.
  const [leftAt, setLeftAt] = useState<number>(),
    wholeShown = options.asked?.to === 'desk' && options.asked.serial !== leftAt;
  useLookingAround(wholeShown, () => setLeftAt(options.asked!.serial));
  useEffect(() => setLeftAt(options.asked?.serial), [options.in3D]);
  /** There is a desk to show: something stands or is plugged beside the rack. */
  const shown = !!desk && (rack === null || desk.things.length > 1 || desk.cables.length > 0);
  const empty = hand.hand.kind === 'empty' && !thingHand.now;
  const chosenCable = chosen?.on === 'cable' ? cables.find(({ id }) => id === chosen.cable) : undefined;
  const chosenDevice = chosen && 'thing' in chosen ? chosen.thing : null,
    chosenThing = handled.find(item => item.thing.id === chosenDevice);
  const name = (end: DeskEnd) => endName(parts, end);

  const take = (thing: string, grip: Point | null) => {
    if (hand.hand.kind !== 'empty') return;
    choose({ on: 'thing', thing });
    thingHand.take(thing, grip);
  };
  const removeCable = (id: string) => {
    choose(null);
    void options.carryOut({ name: 'unplug_cable', params: { cables: [id] } });
  };
  const colorCable = (id: string, color: string) =>
    void options.carryOut({ name: 'color_cable', params: { cables: [id], color } });
  /** Set from asking for a rack that isn't there yet until it stands on the desk it was asked for from. */
  const asked = useRef<Asked | null>(null);
  const landed = standing.find(item => item.thing.rack === rack);
  useEffect(() => {
    const from = asked.current;
    if (!from || rack === null || rack === from.rack || !landed || !options.canChange) return;
    asked.current = null;
    if (from.known.has(rack)) return;
    const step = landing(from, rack, landed.name, landed.size, () => crypto.randomUUID());
    if (!step) return say(`No room left on the desk: ${landed.name} is open by itself`);
    const thing = step.ops.flatMap(op => (op.put?.thing.rack === rack ? [op.put.thing.id] : []))[0]!;
    void changeDesk(operations => operations.changeTogether(step)).then(done => done && camera({ to: 'added', thing }));
  }, [rack, !!landed, options.canChange]);
  /** Takes the rack that stands there to hand; the first one goes by no document of its own. */
  const openRack = (thing: string) => {
    const there = standing.find(item => item.thing.id === thing),
      id = there?.thing.rack;
    return id ? store.open(id === RACK_ID ? null : { rack: id }) : Promise.resolve(false);
  };
  /** Brings a rack to hand and chooses it, so that it can be moved and taken away like any other thing. */
  const bring = (thing: string) => {
    chooseComing(thing);
    void openRack(thing);
  };
  /** The camera follows what is chosen in the bar. */
  const goTo = async (thing: NamedThing) => {
    const { opens, chooses, camera: there } = barChoice(thing, atHand);
    if (chooses) choose({ on: 'thing', thing: thing.id });
    if (!opens || (await openRack(thing.id))) camera(there);
  };
  /** Another rack than this one on the desk, which comes to hand when this one goes. */
  const otherRack = (than: string) => standing.find(({ thing }) => thing.rack && thing.id !== than)?.thing.id;
  const canTakeAway = (id: string) => {
    const item = handled.find(other => other.thing.id === id);
    return !!item && id !== studioId(HOLDER);
  };
  const takeAway = (id: string) => {
    if (!canTakeAway(id)) return;
    thingHand.putBack();
    choose(null);
    const next = id === atHand ? otherRack(id) : undefined;
    const taken = studio.find(item => item.thing.id === id);
    if (taken)
      return void change(
        [...makeWay(standing), { studio: { kind: taken.studio, off: true } }],
        `Took ${aThing(taken.name)} off the desk`,
      );
    if (standing.some(item => item.thing.id === id && item.thing.gear))
      return void options.carryOut({ name: 'remove_device', params: { thing: id } });
    // The rack at hand leaves its desk first, and another one of that desk comes to hand.
    void changes.takeAway(id).then(done => {
      if (done && next) void openRack(next);
    });
  };
  const arrived = (made: Promise<string | null>) =>
    void made.then(id => {
      if (!id) return;
      choose({ on: 'thing', thing: id });
      camera({ to: 'added', thing: id });
    });
  const putGear = (id: string) => {
    changePreference<string[]>(RECENT_GEAR, [], used => [id, ...used.filter(other => other !== id)].slice(0, RECENT));
    openSheet(null);
    arrived(
      options
        .carryOut({ name: 'add_device', params: { gear: id } })
        .then(made => (made.done ? (made.value as string) : null)),
    );
  };

  const [lookedAtId, setLookedAt] = useState<string | null>(null);
  const isDevice = (id: string) => standing.some(item => item.thing.id === id && !!item.thing.gear);
  /** A module in focus, a sheet or the thing in hand comes before looking at a device. */
  const closeUp = lookedAtId && !focusedId && !sheet && !thingHand.now && isDevice(lookedAtId) ? lookedAtId : null;
  useEffect(() => {
    if (lookedAtId && !closeUp) setLookedAt(null);
  }, [lookedAtId, closeUp]);
  /** Its knobs turn while it is looked at, so it is chosen. The same one again, or none, steps back. */
  const lookAt = (id: string | null) => {
    if (id && id !== closeUp && isDevice(id)) {
      choose({ on: 'thing', thing: id });
      setLookedAt(id);
    } else setLookedAt(null);
  };

  function click(target: DeskTarget) {
    const meaning = meaningOfClick(target, {
      hand: hand.hand.kind,
      rack,
      thing: id => things.find(thing => thing.id === id) ?? studio.find(item => item.thing.id === id)?.thing,
      cable: id => cables.find(item => item.id === id),
      gone: end => portAt(parts, end) === null,
    });
    switch (meaning.do) {
      case 'keep-module':
        return say('A module stays in its rack for now');
      case 'plug':
        return void cable.connect(meaning.end);
      case 'miss':
        return hand.missJack();
      case 'open':
        return bring(meaning.thing);
      case 'choose':
        return choose(meaning.chosen);
      case 'click-control': {
        choose({ on: 'control', thing: meaning.thing, id: meaning.control });
        const device = deviceAt(meaning.thing)?.gear,
          control = device && gearControls(device).find(c => c.id === meaning.control);
        if (control && positioningOf(control)?.kind === 'steps')
          turning.click({ thing: meaning.thing, control: meaning.control });
        return;
      }
      case 'pull':
        return cable.pull(meaning.cable, meaning.side);
    }
  }

  const views = useMemo(
    () => thingViews({ atHand, standing, gear, racks: state.racks, aimed: thingHand.now, valuesOf: turning.valuesOf }),
    [atHand, standing, gear, state.racks, thingHand.now?.thing.id, thingHand.now?.place, turning.draft],
  );
  const lines = useMemo(() => cableViews(cables, parts), [cables, parts]);
  const around = useMemo(
    (): Around | null =>
      project && atHand !== null
        ? {
            thing: atHand,
            things: parts.things,
            cables,
            tags,
            parts,
            nameOf: id => (id === SPEAKERS ? 'Speakers' : standing.find(item => item.thing.id === id)?.name),
          }
        : null,
    [!project, atHand, cables, tags, parts, standing],
  );
  /** What of the studio is moved shows where it is aimed. */
  const furnished = useMemo(() => {
    const kept = arrangement(studio, desk?.studio ?? NOTHING_OF_THE_STUDIO),
      held = studio.find(item => item.thing.id === thingHand.now?.thing.id);
    return held
      ? [...kept.filter(item => item.kind !== held.studio), { kind: held.studio, place: inSteps(thingHand.now!.place) }]
      : kept;
  }, [desk?.studio, studio, thingHand.now?.thing.id, thingHand.now?.place]);
  /** Where the holder's stand is, or where it is aimed. */
  const stoodAt =
    thingHand.now?.thing.id === studioId(HOLDER)
      ? inSteps(thingHand.now.place)
      : holder?.placed
        ? holder.thing.place
        : undefined;
  // A desk without a rack is all there is to draw. In 3D the studio stands around a rack by itself too.
  const drawn = rack === null || ((shown || options.in3D) && !!project && atHand !== null);
  const scene: DeskScene | null =
    drawn && views
      ? {
          // The room stands around a rack that is on no desk yet, in 3D.
          id: desk?.id ?? ownDeskId(rack ?? '', []),
          things: views,
          atHand,
          cables: lines,
          tags,
          studio: furnished,
          holder: stoodAt ? { stand: stoodAt } : desk?.holder,
          selectedThing: thingHand.now?.thing.id ?? (chosen?.on === 'thing' ? chosen.thing : null),
          fixedThing: holder?.hung ? holder.thing.id : undefined,
          // One that has left the desk for a rack is chosen no more.
          selectedCable: chosenCable?.id ?? null,
          chosen: chosen && (chosen.on === 'jack' || chosen.on === 'control') ? chosen : null,
          pointedBack: pointed,
          closeUp,
          inHand: thingHand.now ? { thing: thingHand.now.thing.id, fits: !thingHand.why, why: thingHand.why } : null,
          cableInHand:
            hand.hand.kind === 'cable'
              ? { plugged: cable.plugged, color: cable.color, cable: cable.moving?.id ?? null }
              : null,
          onDeskClick: click,
          onRaiseBack: setPointed,
          pointedThing: empty ? hovered : null,
          onPointThing: setHovered,
          onLookAt: lookAt,
          deskTurnOf(target) {
            // A drag over a device that is not chosen moves the picture, so that nothing is turned in passing.
            if (!empty || target.on !== 'control' || chosenDevice !== target.thing) return null;
            const turn = turning.drag({ thing: target.thing, control: target.id });
            return {
              ...turn,
              by(dx, dy) {
                choose({ on: 'control', thing: target.thing, id: target.id });
                turn.by(dx, dy);
              },
            };
          },
          onPullDeskPlug(id, side) {
            const item = cables.find(known => known.id === id);
            if (item) cable.pull(item, side);
          },
          onTakeThing: take,
          onAimThing: thingHand.aim,
          onPutThing: () => void thingHand.put(),
          onPutBackThing: thingHand.putBack,
        }
      : null;

  const plusAt = useMemo((): Point | null => {
    // A desk with nothing on it has its + in the middle.
    if (!standing.length) return rack === null ? middleOf(deskUnder([])) : null;
    if (rack !== null && !project) return null;
    const outlines = standing.flatMap(outlinesOf);
    return plusPlace(outlines, deskUnder(outlines));
  }, [standing, rack]);
  const [plusNear, setPlusNear] = useState(false);
  const quiet =
    empty && !chosen && !closeUp && selected.selection.kind === 'nothing' && !focusedId && !sheet && !lookOnly;
  const openChoice = () => {
    asked.current = null;
    openSheet(DESK_CHOICE);
  };

  const doings = deskDoings(
    {
      chosen,
      standing: handled,
      atHand,
      shown,
      quiet,
      lookOnly,
      closeUp,
      hand: hand.hand.kind,
      held: thingHand.now?.thing.id ?? null,
      moving: cable.moving,
      chosenCable,
      jacksOf: id => {
        const device = deviceAt(id)?.gear;
        return device ? gearPorts(device) : id === SPEAKERS ? SPEAKER_JACKS : [];
      },
      valueOf: (thing, control) => deviceAt(thing)?.values[control],
    },
    {
      choose: { open: openChoice, gear: [...gear.values()], put: putGear },
      choosing: choose,
      lookAt,
      goTo(next) {
        choose(next);
        camera({ to: 'desk' });
      },
      take: thing => take(thing, null),
      takeAway,
      canTakeAway,
      takeRackAway: () => atHand !== null && takeAway(atHand),
      openRack: bring,
      nudge: thingHand.nudge,
      turnThing: thingHand.turn,
      put: () => void thingHand.put(),
      takeCable: end => options.takeCableHere({ desk: end }),
      plug: end => void cable.connect(end),
      removeCable,
      dropMoving(id) {
        hand.putBack();
        removeCable(id);
      },
      color: colorCable,
      turnControl: turning.nudge,
      forgetControl: turning.forget,
      frame: () => camera({ to: wholeShown ? 'rack' : 'desk' }),
      wholeShown,
    },
  );

  const speakerActions = useSpeakerStep({
    project,
    desk,
    rack,
    rackName,
    selection: selected.selection,
    focusedId,
    available: empty && !lookOnly && options.canChange,
    camera,
    changeTogether: step => changeDesk(operations => operations.changeTogether(step)),
  });

  const chosenEnd: DeskEnd | null = chosen?.on === 'jack' ? { thing: chosen.thing, port: chosen.id } : null,
    chosenPort = chosenEnd && portAt(parts, chosenEnd);
  /** Where the cable in hand comes from, if the rack's own hand does not know that jack. */
  const cableFrom =
    hand.hand.kind === 'cable' && cable.plugged && (cable.takesRackJack || cable.plugged.thing !== atHand)
      ? name(cable.plugged)
      : null;

  /** What is chosen shows what can be done with it; the studio's things also around a rack by itself. */
  const hasMenu = (shown || (!!chosenThing && 'studio' in chosenThing)) && empty && !sheet;
  return {
    /** The desk in view, or that of the rack in view, as it is seen; null while there is none. */
    desk,
    around,
    scene,
    /** A new cable whose first plug is in this jack or on this pin of the desk. */
    takeCable: cable.takeFrom,
    /** The jack or pin of the desk that is pointed at. */
    endAt: (target: DeskTarget) => pointedDeskEnd(cables, target),
    /** The chosen cable, while its menu is up. */
    menuCableId: (hasMenu && chosenCable?.id) || null,
    /** The desk is still being looked for, or something on it is still being read. */
    coming: !store.deskSought || (!!desk && state.coming),
    rackForDesk: asked.current !== null,
    plusAt: quiet ? plusAt : null,
    plusNear,
    plus: quiet ? <DeskPlus onClick={openChoice} onNear={setPlusNear} /> : null,
    menu: (workbench: Workbench): OpenMenu | null =>
      hasMenu
        ? openDeskMenu({
            workbench,
            cable: lines.find(({ id }) => id === chosenCable?.id),
            thing:
              chosen?.on === 'thing' && chosenThing
                ? {
                    id: chosenThing.thing.id,
                    name: chosenThing.name,
                    leaves: canTakeAway(chosenThing.thing.id),
                    ...(chosenThing.thing.id === studioId(HOLDER) && { moves: !holder?.hung, ways: holderWays }),
                  }
                : undefined,
            name,
            field: selected.menuField,
            onColor: colorCable,
            onNote: changes.noteCable,
            onUnplug: (item, side) => cable.pull(item, side),
            onRemoveCable: removeCable,
            onTake: id => take(id, null),
            onTakeAway: takeAway,
          })
        : null,
    actions: [
      ...speakerActions,
      ...deskActions(doings),
      ...holderWays.map(({ id, title, run }): Action => ({
        id: `desk.holder.${id}`,
        title,
        words: 'cable holder stand side',
        group: 'Studio',
        when: () => empty,
        run,
      })),
    ],
    /** Set while a thing is moved, with why it does not fit where it is. */
    held: thingHand.now ? { thing: thingHand.now.thing.id, name: thingHand.now.name, why: thingHand.why } : null,
    cableFrom,
    spoken: spokenDesk({
      held: thingHand.now ? { name: thingHand.now.name, why: thingHand.why } : null,
      cableFrom,
      jack: chosenPort ? { name: name(chosenEnd), direction: chosenPort.direction, pin: isPin(chosenPort) } : null,
      thing: chosen?.on === 'thing' ? (chosenThing?.name ?? (chosenDevice === SPEAKERS ? 'Speakers' : null)) : null,
      cable: chosenCable ? { from: name(chosenCable.from), to: name(chosenCable.to) } : null,
      plugs: hand.hand.kind === 'cable',
    }),
    /** What the rack in view does while the cable in hand comes from another thing. */
    rackHandlers: (): Partial<SceneProps> =>
      cable.takesRackJack && !thingHand.now
        ? { onPlugIn: cable.plugRack, onDropPlug: jack => (jack ? cable.plugRack(jack) : hand.putBack()) }
        : {},
    /** A jack of the rack was chosen with the keyboard: true if the desk takes the cable there. */
    plugRack: (jack: Parameters<typeof cable.plugRack>[0]) => cable.takesRackJack && (cable.plugRack(jack), true),
    /** One step back on the desk; false if there was nothing of its own. */
    back() {
      if (thingHand.now) thingHand.putBack();
      else if (closeUp) setLookedAt(null);
      else if (chosen && !sheet && hand.hand.kind === 'empty') choose(null);
      else return false;
      return true;
    },
    putBack: thingHand.putBack,
    /** What the bar at the top names; the rack at hand is always among the racks. */
    bar: {
      racks: standing.flatMap(({ thing, name }) =>
        thing.rack
          ? [{ id: thing.id, name, atHand: thing.id === atHand, go: () => void goTo({ id: thing.id, kind: 'rack' }) }]
          : [],
      ),
      gear: standing.flatMap(({ thing, name }) =>
        thing.gear
          ? [
              {
                id: thing.id,
                name,
                go: () => void goTo({ id: thing.id, kind: 'gear' }),
              },
            ]
          : [],
      ),
      add: openChoice,
    } as BarThings,
    choice: {
      gear: [...gear.values()],
      racks: state.offers,
      /** A rack that is asked for now is to stand on this desk. */
      askForRack(wanted = true) {
        asked.current = wanted
          ? {
              desk,
              rack,
              standing,
              keptPlaces,
              studio,
              known: new Set([...(rack === null ? [] : [rack]), ...state.ownRacks]),
            }
          : null;
      },
      putGear,
      /** What of the studio was taken off and can be put back, each once. */
      studio: STUDIO_KINDS.flatMap(kind =>
        desk?.studio?.some(item => item.kind === kind && item.off) ? [{ kind, name: STUDIO_NAMES[kind] }] : [],
      ),
      putStudio(kind: StudioDecor) {
        openSheet(null);
        const { width, depth } = STUDIO_SIZE[kind],
          place = freePlace({ width, depth }, false, obstaclesOf(handled));
        if (!place) return say('There is no room left on the desk');
        arrived(
          change(
            [...makeWay(standing), { studio: { kind, place: inSteps(place) } }],
            `Added ${aThing(STUDIO_NAMES[kind])}`,
          ).then(done => (done ? studioId(kind) : null)),
        );
      },
      /**
       * Whether a rack as large as this one would still find room. If not, that is said before one is made, with the way
       * to make it all the same, by itself.
       */
      roomForRack(byItself: () => void): boolean {
        const size = standing.find(item => item.thing.rack === rack)?.size;
        if (!size || nextPlace(size, true, obstaclesOf([...standing, ...keptPlaces]))) return true;
        notify({
          text: 'There is no room on the desk for another rack. Take something off first, or open one by itself.',
          action: { label: 'Open it by itself', run: byItself },
        });
        return false;
      },
      putRack(id: string) {
        const offer = state.offers.find(item => item.id === id);
        if (!offer) return;
        openSheet(null);
        arrived(changes.put({ rack: id }, offer.name, offer));
      },
    },
    patch: patchLines(lines, name, id => {
      openSheet(null);
      choose({ on: 'cable', cable: id });
      camera({ to: 'desk' });
    }),
  };
}
export type DeskControl = ReturnType<typeof useDesk>;
