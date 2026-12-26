/**
 * The desk in the studio: what both views get of it, what is chosen or held on it, and what can be done with it. The
 * documents themselves are the client's.
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import type { useProject } from '../client/useProject';
import { SPEAKER_PORTS, SPEAKERS, type DeskEnd, type DeskOp, type Project } from '../generated/contracts.ts';
import { PALETTE, removeCables } from '../model/commands.ts';
import { endName, gearPorts, plugsOf, portAt, sameEnd, SPEAKER_JACKS } from '../model/desk/cables.ts';
import { deskFor } from '../model/desk/deskSize.ts';
import { freePlace } from '../model/desk/freePlace.ts';
import { rectAround, type Point } from '../model/desk/outline.ts';
import { plusPlace } from '../model/desk/plusPlace.ts';
import { positioningOf } from '../model/knobPosition.ts';
import { patchName } from '../model/patchName.ts';
import { NOTHING } from '../model/selection.ts';
import { RACK_ID } from '../planning/model/workspace.ts';
import type { DeskCableView, DeskScene, DeskTarget, ThingView } from '../views/desk.ts';
import type { SceneProps } from '../views/scene.ts';
import type { Workbench } from '../workbench/api.ts';
import type { HandControl } from '../workbench/useHand.ts';
import type { useSelection } from '../workbench/useSelection.ts';
import { deskActions, type DeskDoings } from './deskActions.ts';
import { DeskPlus } from './DeskChoice.tsx';
import { DeskCableMenu, ThingMenu } from './DeskMenu.tsx';
import { inSteps, outlineOf } from './layout.ts';
import { spokenDesk } from './spoken.ts';
import { useDeskCable } from './useDeskCable.ts';
import { useDeskState } from './useDeskState.ts';
import { useGearTurning } from './useGearTurning.ts';
import { useThingHand } from './useThingHand.ts';

/** The sheet with what can be put on the desk. */
export const DESK_CHOICE = 'desk.put';

type Chosen =
  | { on: 'thing'; thing: string }
  | { on: 'jack' | 'control'; thing: string; id: string }
  | { on: 'cable'; cable: string }
  | null;

type Options = {
  store: ReturnType<typeof useProject>;
  hand: HandControl;
  selected: ReturnType<typeof useSelection>;
  sheet: string | null;
  openSheet: Workbench['openSheet'];
  focusedId: string | null;
  /** The rack is only looked at: on a phone, as another state, or while its case is made. */
  lookOnly: boolean;
  camera: Workbench['camera'];
  notify: Workbench['notify'];
  change: Workbench['change'];
  changeDesk(
    work: (operations: Pick<ReturnType<typeof useProject>, 'changeDesk' | 'changeBoth'>) => Promise<boolean>,
  ): Promise<boolean>;
};

const NO_CABLES: DeskCableView[] = [];

export function useDesk({
  store,
  hand,
  selected,
  sheet,
  openSheet,
  focusedId,
  lookOnly,
  camera,
  notify,
  change: changeRack,
  changeDesk,
}: Options) {
  const project = store.project,
    desk = store.desk?.desk ?? null,
    rack = store.document?.rack ?? RACK_ID,
    rackName = store.document?.name ?? (project ? patchName(project.name) : '');
  const say = (text: string) => notify({ text });
  const change = (ops: DeskOp[], title: string) => changeDesk(operations => operations.changeDesk(ops, title));
  const changeBoth = (work: (current: Project) => Project, ops: DeskOp[], title: string) =>
    changeDesk(operations => operations.changeBoth(work, ops, title));

  const { select, selection } = selected;
  const [chosen, setChosen] = useState<Chosen>(null);
  /** The desk cable whose note is being written. */
  const [noting, setNoting] = useState<string | null>(null),
    framedRack = useRef(false);
  const choosing = sheet === DESK_CHOICE || sheet === 'search';
  const state = useDeskState(desk, rack, project, rackName, choosing, sheet === DESK_CHOICE);
  const { things, standing, parts, gear, atHand } = state;
  const thingHand = useThingHand(standing, change, say);
  const cables = desk?.cables;
  const cable = useDeskCable({
    hand,
    project,
    parts,
    cables: cables ?? [],
    atHand,
    change,
    changeBoth,
    changeRack: (work, title) => changeRack(work, undefined, { title }),
    notify: say,
    // As in the rack, the cable just plugged in is the one that is chosen.
    onPlugged: id => choose({ on: 'cable', cable: id }),
  });
  const deviceAt = (id: string) => {
    const thing = things.find(item => item.id === id),
      device = thing?.gear ? gear.get(thing.gear) : undefined;
    return device ? { gear: device, values: thing!.values ?? {} } : null;
  };
  const turning = useGearTurning(deviceAt, change);
  /** What is pointed at, as far as a back folds up for it. */
  const [pointedThing, setPointedThing] = useState<string | null>(null);
  const pointed = useRef<DeskTarget | null>(null);
  /** There is a desk to show: something stands or is plugged beside the rack. */
  const shown = !!desk && (desk.things.length > 1 || desk.cables.length > 0);

  // One thing is chosen at a time, on the desk or in the rack.
  useEffect(() => {
    if (selection.kind !== 'nothing') setChosen(null);
  }, [selection]);
  useEffect(() => {
    setChosen(null);
    thingHand.putBack();
  }, [rack]);
  const choose = (next: Chosen) => {
    select(NOTHING);
    setChosen(next);
  };

  const chosenDevice = chosen && 'thing' in chosen ? chosen.thing : null,
    chosenThing = standing.find(item => item.thing.id === chosenDevice);
  const chosenCable = chosen?.on === 'cable' ? cables?.find(({ id }) => id === chosen.cable) : undefined;
  const chosenEnd: DeskEnd | null = chosen?.on === 'jack' ? { thing: chosen.thing, port: chosen.id } : null;
  const empty = hand.hand.kind === 'empty' && !thingHand.now;
  /** A cable can be taken to another thing by keys as well. */
  const roams = !thingHand.now && hand.hand.kind !== 'modules' && !lookOnly;

  const take = (thing: string, grip: Point | null) => {
    if (hand.hand.kind !== 'empty') return;
    choose({ on: 'thing', thing });
    thingHand.take(thing, grip);
  };
  const takeAway = (id: string) => {
    const item = standing.find(other => other.thing.id === id);
    if (!item) return;
    thingHand.putBack();
    setChosen(null);
    void change([{ takeAway: { thing: id } }], `Took the ${item.name} off the desk`);
  };

  /** Puts a new thing on the next free place; no question is asked. */
  async function put(thing: { gear: string } | { rack: string }, name: string, size: { width: number; depth: number }) {
    openSheet(null);
    const place = freePlace(size, standing.map(outlineOf));
    if (!place) {
      say('There is no room left on the desk');
      return;
    }
    const id = crypto.randomUUID();
    if (await change([{ put: { thing: { id, ...thing, place: inSteps(place) } } }], `Put the ${name} on the desk`)) {
      choose({ on: 'thing', thing: id });
      camera({ to: 'desk' });
    }
  }
  const putGear = (id: string) => {
    const device = gear.get(id);
    if (device) void put({ gear: id }, device.model, { width: device.size.widthMm, depth: device.size.depthMm });
  };

  const removeCable = (id: string) => {
    setChosen(null);
    void change([{ disconnect: { cable: id } }], 'Removed the cable');
  };
  const styleCable = (id: string, style: { color?: string; annotation?: string }) => {
    const held = cables?.find(item => item.id === id);
    return held
      ? change(
          [{ style: { cable: id, color: held.color, annotation: held.annotation, ...style } }],
          style.color ? 'Coloured the cable' : 'Changed the note of the cable',
        )
      : Promise.resolve(false);
  };

  const controlOf = chosen?.on === 'control' ? { thing: chosen.thing, control: chosen.id } : null;
  const jacksOf = (thing: string) => {
    const device = deviceAt(thing)?.gear;
    return device ? gearPorts(device) : thing === SPEAKERS ? SPEAKER_JACKS : [];
  };

  /** What a click on something beside the rack at hand means, by what is in the hand. */
  function click(target: DeskTarget) {
    if (thingHand.now) return void thingHand.put();
    if (hand.hand.kind === 'modules') return void say('A module stays in its rack for now');
    const kept =
      target.on === 'cable' || target.on === 'plug' ? cables?.find(({ id }) => id === target.cable) : undefined;
    if (hand.hand.kind === 'cable') {
      if (target.on === 'jack') void cable.connect({ thing: target.thing, instance: target.instance, port: target.id });
      // A plug in a jack stands for that jack.
      else if (target.on === 'plug' && kept) void cable.connect(kept[target.side]);
      else hand.missJack();
      return;
    }
    switch (target.on) {
      case 'thing': {
        const item = standing.find(other => other.thing.id === target.thing);
        if (item?.thing.rack && item.thing.rack !== rack) void store.open({ rack: item.thing.rack, name: item.name });
        else choose(item?.thing.gear ? { on: 'thing', thing: target.thing } : null);
        return;
      }
      case 'jack':
        return choose({ on: 'jack', thing: target.thing, id: target.id });
      case 'control': {
        choose({ on: 'control', thing: target.thing, id: target.id });
        const device = deviceAt(target.thing),
          control = device && [...device.gear.top.controls, ...device.gear.back.controls].find(c => c.id === target.id);
        if (control && positioningOf(control)?.kind === 'steps')
          turning.click({ thing: target.thing, control: target.id });
        return;
      }
      case 'cable':
      case 'plug': {
        if (!kept) return;
        const loose = target.on === 'plug' && !portAt(parts, kept[target.side]);
        if (target.on === 'plug' && (loose || chosenCable?.id === kept.id)) cable.pull(kept, target.side);
        else choose({ on: 'cable', cable: kept.id });
        return;
      }
      case 'desk':
        setChosen(null);
        select(NOTHING);
    }
  }

  const cableViews = useMemo(
    (): DeskCableView[] =>
      cables?.map(item => {
        const from = portAt(parts, item.from),
          to = portAt(parts, item.to);
        return {
          ...item,
          loose: { from: from === null, to: to === null },
          plugs: from && to ? plugsOf(from, to) : null,
        };
      }) ?? NO_CABLES,
    [cables, parts],
  );
  const views = useMemo(
    (): ThingView[] =>
      standing.flatMap(({ thing, name, size, place }): ThingView[] => {
        const at = thingHand.now?.thing.id === thing.id ? thingHand.now.place : place,
          base = { id: thing.id, name, place: at, footprint: size };
        if (thing.gear) {
          const device = gear.get(thing.gear)!;
          return [
            { ...base, kind: 'gear' as const, gear: device, values: turning.valuesOf(thing.id, thing.values ?? {}) },
          ];
        }
        const held = state.racks.get(thing.rack!);
        return held ? [{ ...base, kind: 'rack' as const, project: held }] : [];
      }),
    [standing, gear, state.racks, thingHand.now?.thing.id, thingHand.now?.place, turning.draft],
  );

  const scene: DeskScene | null =
    shown && project
      ? {
          things: views,
          atHand,
          cables: cableViews,
          selectedThing: thingHand.now?.thing.id ?? (chosen?.on === 'thing' ? chosen.thing : null),
          selectedCable: chosen?.on === 'cable' ? chosen.cable : null,
          chosen: chosen && (chosen.on === 'jack' || chosen.on === 'control') ? chosen : null,
          raised: hand.hand.kind === 'cable' ? (pointedThing ?? (chosen?.on === 'jack' ? chosen.thing : null)) : null,
          inHand: thingHand.now ? { thing: thingHand.now.thing.id, fits: !thingHand.why, why: thingHand.why } : null,
          cableInHand:
            hand.hand.kind === 'cable'
              ? { plugged: cable.plugged, color: cable.color, cable: cable.moving?.id ?? null }
              : null,
          size: desk!.size ?? null,
          invites: cable.invites,
          onDeskClick: target => click(target),
          onDeskPoint(target) {
            pointed.current = target;
            setPointedThing(target && 'thing' in target ? target.thing : null);
          },
          deskTurnOf(target) {
            if (!empty || target.on !== 'control') return null;
            const at = { thing: target.thing, control: target.id },
              turn = turning.drag(at);
            return {
              ...turn,
              by(dx, dy) {
                choose({ on: 'control', thing: target.thing, id: target.id });
                turn.by(dx, dy);
              },
            };
          },
          onTakeThing: take,
          onAimThing: thingHand.aim,
          onPutThing: () => void thingHand.put(),
          onPutBackThing: thingHand.putBack,
        }
      : null;

  const plusAt = useMemo((): Point | null => {
    if (!standing.length || !project) return null;
    const outlines = standing.map(outlineOf),
      firstRect = rectAround(outlines[0]!),
      top = deskFor(firstRect, outlines.slice(1).map(rectAround), (firstRect.minX + firstRect.maxX) / 2);
    return plusPlace(outlines, top);
  }, [standing]);
  const quiet = empty && !chosen && selection.kind === 'nothing' && !focusedId && !sheet && !lookOnly;

  const openChoice = () => openSheet(DESK_CHOICE);
  /** What the keys go through: all that stands on the desk, and the speakers. */
  const order = [...standing.map(item => item.thing.id), SPEAKERS];
  const chosenJacks = chosenDevice && roams ? jacksOf(chosenDevice) : [];
  const doings: DeskDoings = {
    empty: empty && !lookOnly,
    shown,
    choose: { open: openChoice, gear: [...gear.values()], put: putGear },
    roams,
    thing:
      roams && chosenThing?.thing.gear
        ? {
            name: chosenThing.name,
            take: () => take(chosenThing.thing.id, null),
            takeAway: () => takeAway(chosenThing.thing.id),
          }
        : null,
    nextJack: chosenJacks.length
      ? () => {
          const at = chosenJacks.findIndex(({ id }) => id === (chosen?.on === 'jack' ? chosen.id : null));
          choose({ on: 'jack', thing: chosenDevice!, id: chosenJacks[(at + 1) % chosenJacks.length]!.id });
        }
      : null,
    inHand: thingHand.now
      ? {
          nudge: thingHand.nudge,
          turn: thingHand.turn,
          put: () => void thingHand.put(),
          takeAway: () => takeAway(thingHand.now!.thing.id),
        }
      : null,
    cable: {
      take: empty && chosenEnd ? () => cable.takeFrom(chosenEnd) : null,
      plug: hand.hand.kind === 'cable' && chosenEnd ? () => void cable.connect(chosenEnd) : null,
      remove:
        hand.hand.kind === 'cable' && cable.moving
          ? () => {
              const { id } = cable.moving!;
              hand.putBack();
              removeCable(id);
            }
          : empty && chosenCable
            ? () => removeCable(chosenCable.id)
            : null,
      color: empty && chosenCable ? color => void styleCable(chosenCable.id, { color }) : null,
      note: empty && chosenCable ? () => setNoting(chosenCable.id) : null,
    },
    control:
      empty && controlOf
        ? {
            turn: notches => turning.nudge(controlOf, notches),
            forget:
              deviceAt(controlOf.thing)?.values[controlOf.control] !== undefined
                ? () => turning.forget(controlOf)
                : null,
          }
        : null,
    nextThing:
      roams && shown
        ? () => {
            const next = order[(order.indexOf(chosenDevice ?? atHand) + 1) % order.length]!;
            choose(next === atHand ? null : { on: 'thing', thing: next });
          }
        : null,
    frame() {
      framedRack.current = !framedRack.current;
      camera({ to: framedRack.current ? 'rack' : 'desk' });
    },
  };

  const name = (end: DeskEnd) => endName(parts, end);
  const chosenPort = chosenEnd && portAt(parts, chosenEnd);
  /** Where the cable in hand comes from, if that is not a jack of the rack. */
  const cableFrom =
    hand.hand.kind === 'cable' && cable.plugged && cable.plugged.thing !== atHand ? name(cable.plugged) : null;

  return {
    scene,
    plusAt: quiet ? plusAt : null,
    plus: quiet ? <DeskPlus onClick={openChoice} /> : null,
    menu:
      !shown || !empty || sheet ? null : chosenCable ? (
        <DeskCableMenu
          key={chosenCable.id}
          cable={cableViews.find(({ id }) => id === chosenCable.id)!}
          from={name(chosenCable.from)}
          to={name(chosenCable.to)}
          onColor={color => void styleCable(chosenCable.id, { color })}
          onNote={annotation => styleCable(chosenCable.id, { annotation })}
          onUnplug={side => cable.pull(chosenCable, side)}
          onRemove={() => removeCable(chosenCable.id)}
          writing={noting === chosenCable.id}
          onWriting={writing => setNoting(writing ? chosenCable.id : null)}
        />
      ) : chosen?.on === 'thing' && chosenThing ? (
        <ThingMenu
          name={chosenThing.name}
          onTake={() => take(chosenThing.thing.id, null)}
          onRemove={() => takeAway(chosenThing.thing.id)}
        />
      ) : null,
    actions: deskActions(doings),
    /** Set while a thing is moved, with why it does not fit where it is. */
    held: thingHand.now ? { thing: thingHand.now.thing.id, name: thingHand.now.name, why: thingHand.why } : null,
    cableFrom,
    spoken: spokenDesk({
      held: thingHand.now ? { name: thingHand.now.name, why: thingHand.why } : null,
      cableFrom,
      jack: chosenPort ? { name: name(chosenEnd), direction: chosenPort.direction } : null,
      thing: chosen?.on === 'thing' ? (chosenThing?.name ?? (chosenDevice === SPEAKERS ? 'Speakers' : null)) : null,
      cable: chosenCable ? { from: name(chosenCable.from), to: name(chosenCable.to) } : null,
      plugs: hand.hand.kind === 'cable',
    }),
    /** What the rack in view does while something of the desk is in the hand. */
    rackHandlers: (): Partial<SceneProps> =>
      thingHand.now
        ? {
            onSelect: () => void thingHand.put(),
            onSelectPart: () => void thingHand.put(),
            onSelectCable: () => void thingHand.put(),
            onClear: () => void thingHand.put(),
            onPutDown: () => void thingHand.put(),
            onFocus: () => {},
            onTakeModules: () => {},
            onTakeCable: () => {},
            onPullPlug: () => {},
            onTakeLoose: () => {},
            turnOf: () => null,
          }
        : cable.takesRackJack
          ? {
              onPlugIn: cable.plugRack,
              onDropPlug: jack => (jack ? cable.plugRack(jack) : undefined),
            }
          : {},
    /** A jack of the rack was chosen with the keyboard: true if the desk takes the cable there. */
    plugRack: (jack: Parameters<typeof cable.plugRack>[0]) => cable.takesRackJack && (cable.plugRack(jack), true),
    /** One step back on the desk; false if there was nothing of its own. */
    back() {
      if (thingHand.now) thingHand.putBack();
      else if (chosen && !sheet && hand.hand.kind === 'empty') setChosen(null);
      else return false;
      return true;
    },
    putBack: thingHand.putBack,
    choice: {
      gear: [...gear.values()],
      racks: state.offers,
      putGear,
      putRack(id: string) {
        const offer = state.offers.find(item => item.id === id);
        if (offer) void put({ rack: id }, offer.name, offer);
      },
    },
    /** The cables between things, for the list of the patch. */
    patch: cableViews.map(item => ({
      id: item.id,
      color: item.color ?? PALETTE[0]!,
      title: `${name(item.from)} → ${name(item.to)}`,
      detail: [
        ...(['from', 'to'] as const).map(side => (item.loose[side] ? `Loose: was ${name(item[side])}` : '')),
        item.plugs ?? '',
        item.annotation ?? '',
      ]
        .filter(Boolean)
        .join(' · '),
      choose() {
        openSheet(null);
        choose({ on: 'cable', cable: item.id });
        camera({ to: 'desk' });
      },
    })),
  };
}
export type DeskControl = ReturnType<typeof useDesk>;
