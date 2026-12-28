import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { patchOf } from '../views/scene';
import type { FollowsModule } from '../views/focus/followModule';
import type { RackTarget } from '../views/rackGesture';
import { overlayContent } from '../overlays/labels';
import { RackOverlays, type Overlays } from '../overlays/RackOverlays';
import { PerformanceMeter } from './PerformanceMeter';
import type { HoverTarget } from '../rack3d/pointerInput';
import { createSpecialViews } from '../spatial/specialViews';
import { createRackScene, type RackScene, type RackSceneEvents } from '../rack3d/rackScene';
import type { RackSceneProps } from '../rack3d/view/updates';
import './rack3d.css';

export type Rack3DProps = RackSceneProps & {
  performanceMeter: boolean;
  onProgress(fraction: number): void;
  /** This browser can't show 3D at all. Said every time somebody wants to see it. */
  onUnavailable(): void;
  onOutdated(): void;
  onFailure(): void;
  /** The graphics context was taken away and is back, empty: the view has to be built anew. */
  onContextRestored(): void;
};

/** What the pointer is on, in the words both views share. */
function targetOf(project: ReturnType<typeof patchOf>, hover: HoverTarget | null): RackTarget {
  const { instanceId, site, cable, holder } = hover ?? {};
  if (cable) {
    const { id: cableId, side } = cable;
    if (!side) return { on: 'cable', cableId };
    const connection = project.patch.connections.find(({ id }) => id === cableId);
    return connection ? { on: 'plug', cableId, side, endpoint: connection[side] } : { on: 'nothing' };
  }
  if (holder) return { on: 'holder', color: holder };
  if (!instanceId) return { on: 'nothing' };
  return site
    ? { on: site.kind === 'port' ? 'jack' : 'control', instanceId, id: site.id }
    : { on: 'panel', instanceId };
}

/** Stays mounted while the 2D view is shown, so that coming back to it is instant. */
export function Rack3D(props: Rack3DProps) {
  const hostRef = useRef<HTMLDivElement>(null);
  const sceneRef = useRef<RackScene | null>(null);
  const [scene, setScene] = useState<RackScene | null>(null);
  const propsRef = useRef(props);
  propsRef.current = props;
  const [unavailable, setUnavailable] = useState(false);
  useEffect(() => {
    if (unavailable && props.active) props.onUnavailable();
  }, [unavailable, props.active]);
  const [hovered, setHovered] = useState<HoverTarget | null>(null);
  const overlays = useRef<Overlays>(null),
    focusSheet = useRef<FollowsModule>(null);
  const places = useRef<Parameters<RackSceneEvents['onPlacesMoved']> | null>(null);
  const followPlaces = () => {
    if (!places.current) return;
    const [at, view] = places.current;
    overlays.current?.follow(at, view);
    focusSheet.current?.follow(at.focused, view);
  };
  // A picture may have been drawn before the name that belongs into it was there.
  useLayoutEffect(followPlaces);

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;
    let created: RackScene;
    try {
      created = createRackScene(
        host,
        () => propsRef.current,
        {
          onPlacesMoved(...moved) {
            places.current = moved;
            followPlaces();
          },
          onHover: setHovered,
          onHolderSeen: seen => propsRef.current.onHolderSeen(seen),
          onRackInView: inView => propsRef.current.onRackInView(inView),
          onFailure: () => propsRef.current.onFailure(),
          onProgress: fraction => propsRef.current.onProgress(fraction),
          onOutdated: () => propsRef.current.onOutdated(),
        },
        createSpecialViews,
      );
    } catch (error) {
      console.error(error);
      setUnavailable(true);
      propsRef.current.onProgress(1);
      return;
    }
    sceneRef.current = created;
    setScene(created);
    propsRef.current.onScene3D(created);
    // The canvas announces it to itself; only on the way down does anybody else hear of it.
    const restored = () => propsRef.current.onContextRestored();
    host.addEventListener('webglcontextrestored', restored, true);
    return () => {
      host.removeEventListener('webglcontextrestored', restored, true);
      sceneRef.current = null;
      propsRef.current.onScene3D(null);
      setScene(null);
      created.dispose();
    };
  }, []);

  // After every render; the scene works out itself what a change asks of it.
  useEffect(() => sceneRef.current?.update());

  const { cableInHand, menuCableId, rack, active } = props,
    project = patchOf(props),
    focusedId = rack?.focusedId ?? null;
  const carry = (pointerId: number, at: { x: number; y: number }, time: number) =>
    sceneRef.current?.followPress(pointerId, at, time) ?? true;
  return (
    <section className="rack3d" aria-label="Rack in 3D">
      <div className="rack3d__canvas" data-testid="rack3d-canvas" ref={hostRef} />
      {!unavailable && (
        <>
          <RackOverlays
            ref={overlays}
            content={overlayContent(props, targetOf(project, hovered), false)}
            large={!!cableInHand}
            menu={menuCableId ? props.cableMenu : null}
            plus={props.plus}
            deskMenu={props.deskMenu}
            onTake={id => props.onTakeModules(id, null)}
            onTakeThing={id => props.desk?.onTakeThing(id, null)}
            onPull={props.onPullPlug}
            onCarry={carry}
          />
          {focusedId && props.focusSheet?.(focusSheet)}
          {scene && props.performanceMeter && active && <PerformanceMeter source={scene} />}
        </>
      )}
    </section>
  );
}
