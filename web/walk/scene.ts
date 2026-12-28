// What stands in the 3D scene itself, for walks that judge what is drawn and not only where a jack is. three.js offers its
// scenes to developer tools on the page, and this listens there: `prepare` has to run before the page opens.
import type { Page } from 'playwright-core';

export type Box = { min: number[]; max: number[] };
/** A target ring around a jack. */
export type Ring = { at: number[]; broken: boolean };
/** A thing of the room or of the studio that may fade out of the way. */
export type Fading = {
  name: string;
  opacity: number;
  wall: boolean;
  seen: { left: number; right: number; top: number; bottom: number };
};

/** As far as this reads three.js. */
type Attribute = { count: number; getX(at: number): number; getY(at: number): number; getZ(at: number): number };
type Node3D = {
  name: string;
  visible: boolean;
  isMesh?: boolean;
  isScene?: boolean;
  parent: Node3D | null;
  children: Node3D[];
  userData: { fading?: { sight?: unknown; wall?: boolean }; opacity?: number };
  matrixWorld: { elements: number[] };
  geometry?: { attributes: Record<string, Attribute>; instanceCount?: number; _maxInstanceCount?: number };
  getObjectByName(name: string): Node3D | undefined;
  traverse(visit: (node: Node3D) => void): void;
};
type Camera = Node3D & {
  isPerspectiveCamera?: boolean;
  aspect: number;
  matrixWorldInverse: { elements: number[] };
  projectionMatrix: { elements: number[] };
};
type Renderer = {
  domElement: HTMLCanvasElement;
  setRenderTarget(target: null): void;
  render(scene: Node3D, camera: Camera): void;
};
type Studio = {
  scene: Node3D;
  camera: Camera;
  renderer: Renderer;
  /** `below` leaves out what is higher. */
  boxOf(node: Node3D, below?: number): Box;
  areaOf(node: Node3D): Fading['seen'];
  seen(point: number[]): { x: number; y: number };
  decorations(): Node3D[];
};
declare global {
  interface Window {
    walkedStudio?: Studio;
  }
}

/** Keeps the scene, the camera and the renderer the studio is drawn with. */
export const prepare = (page: Page) =>
  page.addInitScript(() => {
    const times = (m: number[], [x, y, z, w]: number[]) =>
      [0, 1, 2, 3].map(row => m[row]! * x! + m[row + 4]! * y! + m[row + 8]! * z! + m[row + 12]! * w!);
    /** Some of the points of all that is shown below that node. */
    const pointsOf = (root: Node3D, visit: (point: number[]) => void) =>
      root.traverse(node => {
        const points = node.geometry?.attributes.position;
        if (!node.isMesh || !points) return;
        for (let above: Node3D | null = node; above; above = above.parent) if (!above.visible) return;
        for (let at = 0; at < points.count; at += Math.max(1, Math.floor(points.count / 1500)))
          visit(times(node.matrixWorld.elements, [points.getX(at), points.getY(at), points.getZ(at), 1]).slice(0, 3));
      });
    const tools = new EventTarget();
    (window as unknown as { __THREE_DEVTOOLS__: EventTarget }).__THREE_DEVTOOLS__ = tools;
    tools.addEventListener('observe', event => {
      const renderer = (event as CustomEvent<Renderer & { isScene?: boolean }>).detail;
      if (renderer.isScene || !renderer.render) return;
      const { render } = renderer;
      renderer.render = function (scene, camera) {
        const shown = camera.isPerspectiveCamera && Math.abs(camera.aspect - innerWidth / innerHeight) < 0.02;
        const seen = (point: number[]) => {
          const [x, y, , w] = times(
            camera.projectionMatrix.elements,
            times(camera.matrixWorldInverse.elements, [...point, 1]),
          );
          return { x: ((x! / w! + 1) / 2) * innerWidth, y: ((1 - y! / w!) / 2) * innerHeight };
        };
        if (shown && scene.getObjectByName?.('jack-lights'))
          window.walkedStudio = {
            scene,
            camera,
            renderer,
            boxOf(root, below = Infinity) {
              const box = { min: [Infinity, Infinity, Infinity], max: [-Infinity, -Infinity, -Infinity] };
              pointsOf(root, point => {
                if (point[1]! > below) return;
                box.min = box.min.map((least, axis) => Math.min(least, point[axis]!));
                box.max = box.max.map((most, axis) => Math.max(most, point[axis]!));
              });
              return box;
            },
            areaOf(root) {
              const area = { left: Infinity, right: -Infinity, top: Infinity, bottom: -Infinity };
              pointsOf(root, point => {
                // What is behind the camera has no place in the picture.
                if (times(camera.matrixWorldInverse.elements, [...point, 1])[2]! > -50) return;
                const { x, y } = seen(point);
                area.left = Math.min(area.left, x);
                area.right = Math.max(area.right, x);
                area.top = Math.min(area.top, y);
                area.bottom = Math.max(area.bottom, y);
              });
              return area;
            },
            seen,
            decorations: () =>
              [
                scene.getObjectByName('studio-plants')?.children[1],
                scene.getObjectByName('studio-cactus'),
                scene.getObjectByName('studio-headphones'),
                scene.getObjectByName('studio-thing:lamp') ??
                  scene
                    .getObjectByName('studio-fixtures')
                    ?.children.find(({ name, children }) => !name && children.length),
              ].filter(node => !!node),
          };
        return render.call(this, scene, camera);
      };
    });
  });

export function scene(page: Page) {
  return {
    /** The rings that are drawn, and how many were asked for. */
    rings: () =>
      page.evaluate(() => {
        const lights = window.walkedStudio!.scene.getObjectByName('jack-lights')?.geometry,
          { center, kind } = lights?.attributes ?? {};
        const asked = lights?.instanceCount ?? 0,
          drawn: Ring[] = [];
        if (center && kind)
          for (let at = 0; at < Math.min(asked, lights!._maxInstanceCount ?? asked); at++)
            drawn.push({ at: [center.getX(at), center.getY(at), center.getZ(at)], broken: kind.getX(at) > 0 });
        return { asked, drawn };
      }),
    /** The desk, and what of the studio stands on it. */
    onTheDesk: () =>
      page.evaluate(() => {
        const { scene, boxOf, decorations } = window.walkedStudio!;
        const desk = boxOf(scene.getObjectByName('studio-desk')!);
        return {
          desk,
          // By what touches the desk: leaves may hang over its edge.
          things: decorations()
            .map(node => ({ name: node.name || 'lamp or plant', box: boxOf(node, desk.max[1]! + 15) }))
            .filter(({ box }) => Number.isFinite(box.min[0])),
        };
      }),
    fading: () =>
      page.evaluate(() => {
        const { scene, areaOf } = window.walkedStudio!,
          found: Fading[] = [];
        scene.getObjectByName('studio')!.traverse(node => {
          const { fading, opacity = 1 } = node.userData;
          if (!fading?.sight) return;
          const area = areaOf(node);
          if (!Number.isFinite(area.left)) return;
          let name = '';
          for (let above: Node3D | null = node; above && !name; above = above.parent) name = above.name;
          found.push({
            name,
            opacity,
            wall: !!fading.wall,
            seen: area,
          });
        });
        return found;
      }),
    /** Where the + for the next thing is seen, and where it lies. */
    plus: () =>
      page.evaluate(() => {
        const { scene, seen } = window.walkedStudio!,
          mark = scene.getObjectByName('desk-plus');
        if (!mark?.visible) return null;
        // The sign itself is the last of what the mark is made of.
        let world: number[] = [];
        mark.traverse(({ isMesh, matrixWorld }) => {
          if (isMesh) world = matrixWorld.elements.slice(12, 15);
        });
        return world.length ? { world, at: seen(world) } : null;
      }),
    /** The picture as it is, without the decorations, and without anything but the studio, as PNGs in base 64. */
    withAndWithoutDecorations: () =>
      page.evaluate(() => {
        const { scene, camera, renderer, decorations } = window.walkedStudio!,
          studio = scene.getObjectByName('studio')!,
          things: Node3D[] = [];
        scene.traverse(node => {
          if (!node.isMesh || !node.visible) return;
          for (let above: Node3D | null = node; above; above = above.parent)
            if (above === studio || above.name === 'desk-plus') return;
          things.push(node);
        });
        const shoot = () => {
          renderer.setRenderTarget(null);
          renderer.render(scene, camera);
          return renderer.domElement.toDataURL('image/png').split(',')[1]!;
        };
        const shown = decorations().filter(({ visible }) => visible),
          whole = shoot();
        for (const node of shown) node.visible = false;
        const bare = shoot();
        for (const node of things) node.visible = false;
        const empty = shoot();
        for (const node of [...things, ...shown]) node.visible = true;
        shoot();
        return { whole, bare, empty };
      }),
  };
}
