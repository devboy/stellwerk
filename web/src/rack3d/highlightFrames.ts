import { turnedBy } from '../hardware/controlFootprint.ts';
import * as THREE from 'three';
import { LINES } from '../design/scene.ts';
import type { AnchorOutline, Outline } from '../hardware/controlOutline.ts';
import { DRAW_ORDER } from './drawOrder.ts';
import { PANEL_FRONT_Z } from './hardwareParts.ts';

/** Sizes in screen pixels, so that a frame is as easy to see from far away as from close by. */
type Look = {
  width: number;
  glow: number;
  color: number;
  strength: number;
  sweeps: boolean;
  /** Never drawn smaller than this around its middle. */ least?: number;
  /** Whether nothing in front dims it. */ always?: boolean;
};

const { edge: LIGHT, warn: WARN, refuse: REFUSE } = LINES;
const LOOKS = {
  /** The module everything acts on, and others selected with it. */
  primary: { width: 3, glow: 18, color: LIGHT, strength: 1, sweeps: true },
  companion: { width: 2.5, glow: 7, color: LIGHT, strength: 0.72, sweeps: true },
  /** A jack or control that is selected, or that a click here would reach. */
  part: { width: 2, glow: 8, color: LIGHT, strength: 1, sweeps: false },
  /** The jack a cable in the hand would go into now. From far away it has to stand out among many close by. */
  aimed: { width: 3, glow: 14, color: LIGHT, strength: 1, sweeps: false, least: 12, always: true },
  /** The cap within the frame of its fader. */
  cap: { width: 1.5, glow: 3, color: LIGHT, strength: 0.9, sweeps: false },
  hovered: { width: 1.5, glow: 5, color: LIGHT, strength: 0.8, sweeps: false },
  /** A stretch the modules in hand would fit into, their place as it is now, and one that takes no more. */
  fitting: { width: 1, glow: 5, color: LIGHT, strength: 0.75, sweeps: false },
  landing: { width: 2.5, glow: 9, color: LIGHT, strength: 1, sweeps: false },
  shifting: { width: 2, glow: 7, color: WARN, strength: 0.9, sweeps: false },
  blocked: { width: 2.5, glow: 9, color: REFUSE, strength: 1, sweeps: false },
  warning: { width: 2, glow: 8, color: WARN, strength: 1, sweeps: false },
  /** At what hangs from the hand: that it can be put down where it points, or not. */
  held: { width: 1, glow: 2, color: LIGHT, strength: 0.55, sweeps: false },
  refused: { width: 1.5, glow: 3, color: REFUSE, strength: 0.85, sweeps: false },
} satisfies Record<string, Look>;
export type FrameLook = keyof typeof LOOKS;

/** `raised` lifts it off the panel, onto a part that stands out. */
export type FrameShape = { x: number; y: number; outline: Outline; raised?: number };
/** Something to frame: a shape on a panel, in the panel's own space with Y up. */
/** A `covered` one is hidden by whatever stands in front of it, instead of showing through faintly. */
export type FrameTarget = { key: string; host: THREE.Object3D; shape: FrameShape; look: FrameLook; covered?: boolean };

/** Luminous outlines on panels. They only lie over the picture; they neither light anything nor cast shadows. */
export type HighlightFrames = {
  object: THREE.Object3D;
  /** Shows exactly these. Returns whether the picture changed. */
  show(targets: readonly FrameTarget[]): boolean;
  /** Follows panels that moved. Their world matrices must be current. */
  follow(): void;
  setViewport(height: number, pixelRatio: number): void;
  /** Runs the light once around new frames. Returns whether it is still on its way. */
  animate(now: number, sweeps: boolean): boolean;
  dispose(): void;
};

export const panelShape = (width: number, height: number): FrameShape => ({
  x: width / 2,
  y: -height / 2,
  outline: { shape: 'rect', halfWidthMm: width / 2, halfHeightMm: height / 2, cornerMm: 0.6, angleDeg: 0 },
});
/** The cap of a fader or slide at its place in the slot; `travel` runs from 0 to 1. */
export function capShape({ xMm, yMm, body, cap }: AnchorOutline, travel: number): FrameShape | null {
  if (!cap || body.shape !== 'rect') return null;
  const [x, y] = turnedBy(body.angleDeg, 0, (travel - 0.5) * 2 * (body.halfHeightMm - cap.halfHeightMm));
  return {
    x: xMm + x,
    y: -yMm + y,
    raised: 6,
    outline: {
      shape: 'rect',
      halfWidthMm: cap.halfWidthMm,
      halfHeightMm: cap.halfHeightMm,
      cornerMm: 0.6,
      angleDeg: body.angleDeg,
    },
  };
}
export const siteShape = ({ xMm, yMm, highlight }: AnchorOutline): FrameShape => ({
  x: xMm,
  y: -yMm,
  outline: highlight,
});

const SWEEP_MS = 400;
const HEIGHT_MM = PANEL_FRONT_Z + 0.35;
/** How much of a frame shows through whatever stands in front of it. */
const THROUGH = 0.34;

const vertexShader = /* glsl */ `
uniform vec4 box;
uniform float strength, reach, raised, least;
uniform vec2 viewport, turn;
varying vec2 at;
varying float grown;
void main() {
  vec4 corner = modelViewMatrix * vec4( box.xy + position.xy * box.zw, position.z + raised, 1.0 );
  float perPixel = -corner.z * 2.0 / ( projectionMatrix[ 1 ][ 1 ] * viewport.x );
  // Seen from the side, the same distance on the screen is a longer way on the panel.
  float facing = abs( dot( normalize( corner.xyz ), normalize( normalMatrix * vec3( 0.0, 0.0, 1.0 ) ) ) );
  grown = max( 0.0, least * perPixel - box.z ) * step( 0.5, least );
  // at is in the frame's own axes; turn holds the cosine and sine of its clockwise turn.
  at = position.xy * ( box.zw + grown + reach * perPixel * 1.3 / max( facing, 0.2 ) );
  vec2 placed = vec2( at.x * turn.x + at.y * turn.y, at.y * turn.x - at.x * turn.y );
  gl_Position = strength > 0.0 ? projectionMatrix * modelViewMatrix * vec4( box.xy + placed, position.z + raised, 1.0 ) : vec4( 2.0, 2.0, 2.0, 1.0 );
}`;

const fragmentShader = /* glsl */ `
uniform vec4 box;
uniform vec2 edge, viewport;
uniform vec3 color;
uniform float strength, width, glow, sweep, visibility;
varying vec2 at;
varying float grown;
void main() {
  vec2 past = abs( at ) - box.zw + edge.x;
  float away = length( max( past, 0.0 ) ) + min( max( past.x, past.y ), 0.0 ) - edge.x - grown;
  if ( edge.y > 0.0 ) away = max( away, edge.y - length( at ) );
  float pixels = away / max( length( vec2( dFdx( away ), dFdy( away ) ) ), 1e-6 ) / viewport.y;
  float beside = abs( pixels - width * 0.5 ) - width * 0.5;
  float line = 1.0 - smoothstep( -0.5, 0.5, beside );
  float rim = 1.0 - smoothstep( 0.8, 1.8, beside );
  float halo = exp( -max( beside - 1.0, 0.0 ) * 3.2 / glow ) * smoothstep( glow * 1.5, glow, beside ) * 0.42 * visibility;

  float round = fract( atan( at.x / box.z, at.y / box.w ) / 6.2831853 + 1.0 );
  float behind = sweep * 1.3 - round;
  float light = sweep < 1.0 && behind > 0.0 ? exp( -behind * 8.0 ) * ( 1.0 - sweep * sweep ) : 0.0;

  vec3 bright = mix( color * strength, vec3( 1.0 ), light );
  vec4 mixed = vec4( bright, 1.0 ) * halo * ( strength + light * 1.6 );
  mixed = mix( mixed, vec4( vec3( 0.006 ), 1.0 ), rim * 0.78 );
  mixed = mix( mixed, vec4( bright, 1.0 ), line );
  mixed *= visibility;
  if ( max( mixed.a, mixed.r ) < 0.004 ) discard;
  gl_FragColor = mixed;
}`;

export function createHighlightFrames(): HighlightFrames {
  const object = new THREE.Group();
  object.name = 'highlight-frames';
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute(
    'position',
    new THREE.Float32BufferAttribute([-1, -1, HEIGHT_MM, 1, -1, HEIGHT_MM, 1, 1, HEIGHT_MM, -1, 1, HEIGHT_MM], 3),
  );
  geometry.setIndex([0, 1, 2, 0, 2, 3]);
  const viewport = { value: new THREE.Vector2(1, 1) };

  type Frame = {
    target: FrameTarget | null;
    bornAt: number | null;
    uniforms: Record<string, THREE.IUniform>;
    meshes: THREE.Mesh[];
  };
  const create = (): Frame => {
    const uniforms = {
      viewport,
      box: { value: new THREE.Vector4() },
      turn: { value: new THREE.Vector2(1, 0) },
      edge: { value: new THREE.Vector2() },
      color: { value: new THREE.Color() },
      strength: { value: 0 },
      width: { value: 1 },
      glow: { value: 1 },
      reach: { value: 1 },
      raised: { value: 0 },
      sweep: { value: 1 },
      least: { value: 0 },
    };
    const meshes = [THREE.LessEqualDepth, THREE.GreaterDepth].map(depthFunc => {
      const mesh = new THREE.Mesh(
        geometry,
        new THREE.ShaderMaterial({
          uniforms: { ...uniforms, visibility: { value: depthFunc === THREE.GreaterDepth ? THROUGH : 1 } },
          vertexShader,
          fragmentShader,
          transparent: true,
          premultipliedAlpha: true,
          depthWrite: false,
          depthFunc,
          toneMapped: false,
        }),
      );
      mesh.matrixAutoUpdate = false;
      mesh.frustumCulled = false;
      mesh.renderOrder = DRAW_ORDER.highlight;
      object.add(mesh);
      return mesh;
    });
    return { target: null, bornAt: null, uniforms, meshes };
  };
  // One frame always exists, unseen, so that its shaders are compiled before the first one is needed.
  const frames: Frame[] = [create()];

  const apply = (frame: Frame, target: FrameTarget | null) => {
    frame.target = target;
    frame.meshes.forEach(mesh => {
      mesh.visible = !!target || frame === frames[0];
    });
    if (!target) {
      frame.uniforms.strength!.value = 0;
      return;
    }
    const {
        shape: { x, y, outline, raised = 0 },
        look,
      } = target,
      { width, glow, color, strength, least = 0, always = false }: Look = LOOKS[look],
      uniforms = frame.uniforms;
    (frame.meshes[1]!.material as THREE.ShaderMaterial).uniforms.visibility!.value = always
      ? 1
      : target.covered
        ? 0
        : THROUGH;
    if (outline.shape === 'circle') {
      uniforms.box!.value.set(x, y, outline.radiusMm, outline.radiusMm);
      uniforms.edge!.value.set(outline.radiusMm, outline.innerRadiusMm);
    } else {
      uniforms.box!.value.set(x, y, outline.halfWidthMm, outline.halfHeightMm);
      uniforms.edge!.value.set(outline.cornerMm, 0);
    }
    const angle = outline.shape === 'rect' ? (outline.angleDeg * Math.PI) / 180 : 0;
    uniforms.turn!.value.set(Math.cos(angle), Math.sin(angle));
    uniforms.raised!.value = raised;
    uniforms.color!.value.set(color);
    uniforms.strength!.value = strength;
    uniforms.width!.value = width;
    uniforms.glow!.value = glow;
    uniforms.least!.value = least;
    uniforms.reach!.value = width + glow * 1.5 + 2;
  };
  const same = (a: FrameTarget, b: FrameTarget) =>
    a.host === b.host &&
    a.look === b.look &&
    a.covered === b.covered &&
    JSON.stringify(a.shape) === JSON.stringify(b.shape);

  const frameSet: HighlightFrames = {
    object,
    show(targets) {
      const wanted = new Map(targets.map(target => [target.key, target]));
      let changed = false;
      for (const frame of frames) {
        if (!frame.target) continue;
        const next = wanted.get(frame.target.key);
        wanted.delete(frame.target.key);
        if (next && same(next, frame.target)) continue;
        apply(frame, next ?? null);
        changed = true;
      }
      for (const target of wanted.values()) {
        let frame = frames.find(item => !item.target);
        if (!frame) frames.push((frame = create()));
        apply(frame, target);
        frame.uniforms.sweep!.value = 1;
        frame.bornAt = LOOKS[target.look].sweeps ? -1 : null;
        changed = true;
      }
      if (changed) frameSet.follow();
      return changed;
    },
    follow() {
      for (const { target, meshes } of frames)
        if (target)
          for (const mesh of meshes) {
            mesh.matrix.copy(target.host.matrixWorld);
            mesh.matrixWorldNeedsUpdate = true;
          }
    },
    setViewport(height, pixelRatio) {
      viewport.value.set(Math.max(1, height), pixelRatio);
    },
    animate(now, sweeps) {
      let moving = false;
      for (const frame of frames) {
        if (frame.bornAt === null) continue;
        if (frame.bornAt < 0) frame.bornAt = now;
        const progress = !sweeps || !frame.target ? 1 : Math.min(1, (now - frame.bornAt) / SWEEP_MS);
        frame.uniforms.sweep!.value = progress;
        if (progress === 1) frame.bornAt = null;
        moving = true;
      }
      return moving;
    },
    dispose() {
      geometry.dispose();
      for (const { meshes } of frames) for (const { material } of meshes) (material as THREE.Material).dispose();
      object.clear();
    },
  };
  return frameSet;
}
