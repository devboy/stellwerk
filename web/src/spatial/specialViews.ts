import { LIGHT } from '../design/scene.ts';
import { patchOf } from '../views/scene.ts';
import type { KeyPlace } from '../rack3d/lighting.ts';
import { roomForWords } from '../views/focus/roomForWords.ts';
import { roomForList } from '../views/searchPlace.ts';
import type { CloseShot } from '../rack3d/cameraLimits.ts';
import type { CameraPose } from '../rack3d/cameraRig.ts';
import { UNFOLDED_MM } from '../rack3d/hardwareParts.ts';
import type { SpecialViews, ViewsHost } from '../rack3d/view/specialViews.ts';
import { createFocusView } from './focus/focusView.ts';
import { createSearchInput } from './search/searchInput.ts';
import { createSearchView } from './search/searchView.ts';
import { createStandIns } from './search/standIns.ts';
import { createTakeoverViews } from './takeoverViews.ts';

/**
 * Decides which of the special views has the rack. A module in focus comes first: a view that had taken the rack over
 * stands aside for it and goes on afterwards. The row of a search and the module in focus send each other away.
 */
export function createSpecialViews(host: ViewsHost): SpecialViews {
  const { modules, props, rig } = host;
  const takeovers = createTakeoverViews({ ...host, makeRoom: () => makeRoom() });
  const { rack, cables, director } = takeovers;
  const focus = createFocusView({
    rack,
    cables,
    director,
    unfold: host.unfold,
    jackForwardMm: UNFOLDED_MM.jack,
    updateMatrices: host.updateMatrices,
    stands: host.stands,
  });
  const search = createSearchView({
    standIns: createStandIns(host.kit, host.shapes),
    cables,
    readRack: () => rack.settle(),
  });
  const input = createSearchInput({
    canvas: host.canvas,
    camera: rig.camera,
    search,
    found: () => (host.pointerIsFree() ? (props().rack?.found ?? null) : null),
    wake: host.wake,
  });
  /** Where to look from at what the search found. */
  let foundFrom: CameraPose | null = null;

  /** Takes the search down without a movement, for another view that needs the space. */
  const closeSearch = () => {
    if (!search.active()) return;
    search.close();
    modules.withhold(search.borrowed());
  };
  const makeRoom = () => {
    // From focus, modules set off from where they stand.
    focus.show(null, props().animations);
    closeSearch();
    if (!focus.active()) host.arrive();
    host.cables.emphasise({ lit: null, shown: null });
  };
  /**
   * Brings a module in focus to the front and says where to look from. While a view still has the rack over, the module
   * stays where it is for the moment, but where to look from is the same.
   */
  const closeUp = (id: string, animated: boolean): CloseShot | null => {
    const request = {
      id,
      // Only a module of the rack at hand is ever in focus.
      project: props().rack!.project,
      caseBounds: host.caseBounds(),
      aspect: rig.camera.aspect,
      words: roomForWords(host.viewport().width),
    };
    if (takeovers.active()) return focus.aim(request);
    closeSearch();
    if (!focus.active()) host.arrive();
    return focus.show(request, animated);
  };
  /** The module that is to be in focus. */
  const wantedInFocus = () => {
    const { found, focusedId = null, modulesInHand } = props().rack ?? {};
    return found || modulesInHand ? null : focusedId;
  };
  /** The views say where their light goes as seen from the rack; the lamps are in the world. */
  const inWorld = (key: KeyPlace | null): KeyPlace | null =>
    key && {
      ...key,
      from: key.from.clone().applyMatrix4(host.stands()),
      onto: key.onto.clone().applyMatrix4(host.stands()),
    };
  const showFound = () => {
    const { rack, presentation } = props(),
      found = rack?.found;
    foundFrom =
      takeovers.active() || !found
        ? null
        : search.show({
            project: rack!.project,
            instances: found.instances,
            chosen: found.chosen,
            drawn: found.drawn,
            faceplateOpacity: presentation?.faceplateOpacity ?? 1,
            aspect: rig.camera.aspect,
            words: roomForList(host.viewport().width),
            desk: host.desk(),
          });
    host.wake();
  };
  /** Puts the module in focus where the props say, and ends a search that they no longer list. */
  const followProps = (animated: boolean) => {
    const { found, modulesInHand } = props().rack ?? {},
      wanted = wantedInFocus();
    // What was picked up is needed in the hand at once.
    if (!takeovers.active() && wanted !== focus.focused() && !(wanted && closeUp(wanted, animated)))
      focus.show(null, animated && !modulesInHand);
    if (!found) search.show(null);
  };

  /** What was open at the last refresh, as far as its module ids go. */
  let refreshedFor: string | undefined;

  return {
    objects: { world: takeovers.object, rack: search.object },
    camera: {
      folded: takeovers.folded,
      travelling: takeovers.travelling,
      release: takeovers.releaseCamera,
      home: takeovers.cameraHome,
      overview: animated => takeovers.look(null, animated),
      bounds: () => (takeovers.active() ? takeovers.signalWorld.bounds() : null),
      closeUp,
      closeUpShot: focus.shot,
      found: () => foundFrom,
      heading: takeovers.heading,
      waits: takeovers.waits,
    },
    signal: {
      enter: takeovers.enterSignal,
      look: (ids, animated) => {
        takeovers.look(ids, animated);
      },
      keepClear: takeovers.keepClear,
      followNames: takeovers.followNames,
    },
    fold: takeovers.fold,
    stand: takeovers.stand,
    remember: takeovers.remember,
    recall: takeovers.recall,
    handOver() {
      const modulesInHand = props().rack?.modulesInHand;
      if (!modulesInHand) {
        search.emptyHand();
        return;
      }
      const leader = modules.get(modulesInHand.leader);
      if (leader && search.active())
        search.give(leader.instance.definitionId, { id: leader.instance.id, object: leader.object.group });
      modules.withhold(search.borrowed());
    },
    refresh() {
      const { rack, opened, animations: moves } = props(),
        { modulesInHand, found } = rack ?? {},
        // Another rack can know its modules by the same names: nothing travels from the one that was there before.
        animations = moves && opened === refreshedFor;
      refreshedFor = opened;
      // What the hand or a search holds is where they want it.
      const home = { project: patchOf(props()), rack: rack?.project ?? null, caseBounds: host.caseBounds() };
      takeovers.refresh(home, animations && !modulesInHand && !found);
      if (rack) focus.refresh(rack.project, home.caseBounds, animations);
      if (found) showFound();
    },
    showFound,
    step(seconds, animated, hung) {
      if (hung) takeovers.rehang();
      takeovers.standAside(wantedInFocus() !== null || !!props().desk?.closeUp, animated);
      const progress = takeovers.step(seconds, animated);
      followProps(animated);
      if (!takeovers.active()) host.cameraReturns();
      if (hung) focus.rehang();
      const unfolds = focus.step(seconds, animated, !takeovers.active());
      // The search's row stands apart from the rack, so nothing of the rack has to follow it.
      const searched = search.step(seconds, animated);
      if (searched) modules.withhold(search.borrowed());
      return {
        moved: progress.moved || unfolds,
        redraw: progress.redraw || unfolds,
        searched,
        keyLight: progress.redraw
          ? inWorld(takeovers.keyLight())
          : unfolds && !takeovers.active()
            ? inWorld(focus.keyLight())
            : undefined,
      };
    },
    takesOver: takeovers.active,
    showsDesk: takeovers.showsDesk,
    focusing: focus.active,
    away: () => takeovers.active() || focus.active(),
    inDark: instanceId => takeovers.signalOpen() && !takeovers.signalWorld.graph().moduleIds.includes(instanceId),
    occupied: () => takeovers.active() || focus.active() || search.active(),
    travelling: () => takeovers.travelling() || focus.travelling(),
    closeUp: () => (focus.focused() ? { modules: focus.modules(), cables: focus.cableIds() } : null),
    focusBounds: () => (focus.focused() ? focus.bounds() : null),
    besideFocus: () => (!focus.active() ? null : focus.travelling() ? 'travelling' : focus.neighbours()),
    ownLight: takeovers.light,
    relight(lit) {
      // While a search shows its row, the rest stays as dark as the search has it, so that the row goes into the dark
      // and not out in front of a room that is lit again already.
      if (!search.active()) return lit;
      const { room, rack: rackLight } = LIGHT.search;
      return {
        room,
        places: [
          ...lit.places.flatMap(place => (place.module ? [] : [{ ...place, light: rackLight }])),
          ...search.places(),
        ],
      };
    },
    bringForward: takeovers.bringForward,
    tellPlaces: takeovers.tellPlaces,
    lendSignals() {
      const world = takeovers.signalWorld;
      rack.settle();
      world.read(patchOf(props()), host.caseBounds());
      if (world.empty()) return null;
      // Whatever the user last picked out, a film shows all cables alike.
      world.bringForward(null);
      world.step(0, false);
      return {
        show(progress, seconds) {
          world.show(progress, seconds);
          return { light: world.light(), key: progress > 0 ? inWorld(world.keyLight()) : null };
        },
        corners: ids => world.corners(ids),
        path: world.path,
        moduleIds: () => world.graph().moduleIds,
        nameplate: world.nameplate,
      };
    },
    samples: takeovers.samples,
    dispose() {
      input.dispose();
      search.dispose();
      takeovers.dispose();
    },
  };
}
