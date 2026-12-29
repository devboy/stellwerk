import * as THREE from 'three';
import { springStep, SPRINGS, type Moving } from '../design/motion.ts';
import './displayRange.ts';
import { define } from './surfaceMaterial.ts';
import { SHARED_VALUES, shareWithMaterials } from './sharedValues.ts';

/** A box that stands in the light, in the space of the object it belongs to and moves with. `soft` is how far its light reaches out beyond it. It lights whatever is in it, or only the `module` it belongs to. */
export type LitPlace = {
  key: string;
  object: THREE.Object3D;
  center: THREE.Vector3;
  half: THREE.Vector3;
  light: number;
  soft?: number;
  module?: boolean;
  /** Its light is what it says at once, for whoever moves it along on their own. */ direct?: boolean;
};
/** `room` is the brightness of everything that is in no place, 1 for the studio's own. The first place holds the others. */
export type LitScene = { room: number; places: readonly LitPlace[] };

/** Brings what matters into the light and lets everything else sink into dusk. No lamp changes for it, so no shadow has to be drawn again. */
export type Attention = {
  /** Shows exactly this from now on. Returns whether anything is different. */
  show(scene: LitScene): boolean;
  /** Lets the light come and go. Returns false once it rests. */
  step(seconds: number, animated: boolean): boolean;
  /** Whether anything can be seen of what is in no place. */
  roomSeen(): boolean;
  /** Follows the camera and places that moved. World matrices must be current. Belongs before every picture. */
  follow(camera: THREE.Camera): void;
};

/** So dark that even lamps are only a trace, and can go out without anybody seeing it happen. */
const DARK = 0.0007;
// The signal world puts every module in the dusk that the chosen cables don't reach.
const MOST_PLACES = 48,
  MOST_WIDE = 8;
/** Panels stand side by side, so the light of one ends right at its edge. */
const EDGE_MM = 1.2;
/** What is lit as a whole is lit by its corners. They are closer to the panel beside it than any soft edge, but never on its edge. */
const CORNER_MM = 0.02;

/** What all materials know about it. */
export const attentionValues = shareWithMaterials({
  /** Brightness outside of all places; how many there are; whether there is anything to do at all; how many are wide. They come first. */
  attentionRoom: [new THREE.Vector4(1, 0, 0, 0)],
  /** From the world into each box, in millimetres from its middle. */
  attentionPlaces: Array.from({ length: MOST_PLACES }, () => new THREE.Matrix4()),
  /** Half the size of each box; its light. */
  attentionBoxes: Array.from({ length: MOST_PLACES }, () => new THREE.Vector4()),
  /** Per box: how far its light reaches beyond it. */
  attentionEdges: Array.from({ length: MOST_PLACES }, () => new THREE.Vector4()),
  attentionView: [new THREE.Matrix4()],
});

const lookup = (places: number, reach: string) => /* glsl */ `
${SHARED_VALUES}
float attended( const in vec3 world, const in int count ) {
  float light = attentionRoom[ 0 ].x;
  // Written out by three.js. A loop whose length the driver doesn't know makes Apple's GPU light everything that is hidden behind something else, too.
  #pragma unroll_loop_start
  for ( int i = 0; i < ${places}; i ++ ) {
    if ( UNROLLED_LOOP_INDEX < count ) {
      vec3 beyond = max( abs( ( attentionPlaces[ i ] * vec4( world, 1.0 ) ).xyz ) - attentionBoxes[ i ].xyz, 0.0 );
      light = mix( attentionBoxes[ i ].w, light, smoothstep( 0.0, ${reach}, length( beyond ) ) );
    }
  }
  #pragma unroll_loop_end
  return light;
}
`;
const declarations = /* glsl */ `
#if defined( LIT_AS_ONE )
  ${SHARED_VALUES}
  varying float vAttended;
#else
  ${lookup(MOST_WIDE, 'attentionEdges[ i ].x')}
#endif
#ifdef OWN_LIGHT
  // Whoever draws many at once defines it instead, as each of them has its own.
  #ifndef ownLight
    uniform float ownLight;
  #endif
  /** What reaches far across the scene is equally bright along all of its length, whatever it passes. */
  float litThroughout() { return mix( attentionRoom[ 0 ].y > 0.5 ? attentionBoxes[ 0 ].w : attentionRoom[ 0 ].x, 1.0, ownLight ); }
#endif
`;
const PLACE_OF = {
  physical: 'vec3 attendedAt = cameraPosition - vViewPosition * mat3( viewMatrix );',
  // These know nothing about where they are, so it is worked out from the picture.
  basic:
    'vec4 seenAt = attentionView[ 0 ] * vec4( vec3( gl_FragCoord.xy * displayFrame[ 0 ].xy, gl_FragCoord.z ) * 2.0 - 1.0, 1.0 ); vec3 attendedAt = seenAt.xyz / seenAt.w;',
} as const;
// Belongs to the very end: worked out earlier, it would be in the way of everything the lighting has to keep in mind at once.
for (const name of ['physical', 'basic'] as const) {
  const shader = THREE.ShaderLib[name]!;
  shader.fragmentShader = shader.fragmentShader.replace('void main() {', `${declarations}\nvoid main() {`).replace(
    '#include <opaque_fragment>',
    `#include <opaque_fragment>
  if ( attentionRoom[ 0 ].z > 0.5 && displayFrame[ 0 ].w > 0.5 ) {
    #if defined( OWN_LIGHT )
      float light = litThroughout();
    #elif defined( LIT_AS_ONE )
      float light = vAttended;
    #else
      ${PLACE_OF[name]}
      float light = attended( attendedAt, int( attentionRoom[ 0 ].w ) );
    #endif
    // A lamp is far brighter than any surface. Dimmed like one, it would stay a white line in a black room.
    float glare = max( gl_FragColor.r, max( gl_FragColor.g, gl_FragColor.b ) );
    gl_FragColor.rgb *= mix( light, light * light * light, smoothstep( 3.0, 10.0, glare ) );
  }`,
  );
}

const physical = THREE.ShaderLib.physical!;
physical.vertexShader = physical.vertexShader.replace(
  'void main() {',
  /* glsl */ `
#ifdef LIT_AS_ONE
  ${lookup(MOST_PLACES, CORNER_MM.toFixed(2))}
  varying float vAttended;
#endif
void main() {
  #ifdef LIT_AS_ONE
    #ifdef USE_INSTANCING
      vec4 attendedAt = instanceMatrix * vec4( 0.0, 0.0, 0.0, 1.0 );
    #else
      // A little in front of a panel, where no other one is.
      vec4 attendedAt = vec4( position.xy, position.z + 8.0, 1.0 );
      #ifdef USE_BATCHING
        attendedAt = getBatchingMatrix( getIndirectIndex( gl_DrawID ) ) * attendedAt;
      #endif
    #endif
    vAttended = attentionRoom[ 0 ].z > 0.5 ? attended( ( modelMatrix * attendedAt ).xyz, int( attentionRoom[ 0 ].y ) ) : 1.0;
  #endif
`,
);

/** For what belongs to a module: each of its parts is in the light as a whole or not at all, which doesn't have to be found out pixel by pixel. */
export function litAsOne<Material extends THREE.MeshStandardMaterial>(material: Material): Material {
  define(material, { LIT_AS_ONE: '' });
  return material;
}

/**
 * Takes something out of the light around it, such as a cable from one module to another. The returned value says how
 * much of the studio's light it keeps: 0 for as little as the rack, 1 for all of it.
 */
export function withOwnLight(materials: readonly THREE.MeshStandardMaterial[]): { value: number } {
  const ownLight = { value: 0 };
  for (const material of materials) {
    define(material, { OWN_LIGHT: '' });
    const own = material.onBeforeCompile;
    material.onBeforeCompile = (shader, renderer) => {
      own.call(material, shader, renderer);
      shader.uniforms.ownLight = ownLight;
    };
  }
  return ownLight;
}

type Lit = { place: LitPlace; light: Moving; leaving: boolean };

export function createAttention(): Attention {
  const lit = new Map<string, Lit>(),
    room: Moving = { value: 1, speed: 0 },
    toMiddle = new THREE.Matrix4();
  let wantedRoom = 1,
    order: Lit[] = [],
    stands = 0,
    wides = 0;

  const go = (moving: Moving, target: number, seconds: number, animated: boolean) => {
    if (animated) return springStep(moving, target, SPRINGS.light, seconds);
    moving.value = target;
    moving.speed = 0;
    return false;
  };
  const isPlain = () => {
    for (const { light } of order) if (light.value !== 1) return false;
    return room.value === 1;
  };

  return {
    show(scene) {
      const before = lit.size,
        wanted = new Map(scene.places.map(place => [place.key, place]));
      let changed = wantedRoom !== scene.room;
      wantedRoom = scene.room;
      for (const [key, item] of lit) if (!wanted.has(key) && !item.leaving) item.leaving = changed = true;
      const [first] = scene.places,
        around = (first && lit.get(first.key)?.light) ?? room;
      for (const place of scene.places) {
        const known = lit.get(place.key);
        if (!known) {
          lit.set(place.key, { place, light: { value: around.value, speed: 0 }, leaving: false });
          continue;
        }
        changed ||=
          known.leaving ||
          known.place.light !== place.light ||
          known.place.object !== place.object ||
          known.place.soft !== place.soft ||
          !known.place.half.equals(place.half) ||
          !known.place.center.equals(place.center);
        known.place = place;
        known.leaving = false;
      }
      stands = Math.min(1, scene.places.length);
      const shown = scene.places.map(({ key }) => lit.get(key)!),
        leaving = [...lit.values()].filter(item => item.leaving),
        isModule = ({ place }: Lit) => !!place.module,
        isWide = (item: Lit) => !isModule(item);
      const wide = [...shown.filter(isWide), ...leaving.filter(isWide)].slice(0, MOST_WIDE);
      wides = wide.length;
      order = [...wide, ...leaving.filter(isModule), ...shown.filter(isModule)];
      return changed || lit.size !== before;
    },
    step(seconds, animated) {
      let moving = go(room, wantedRoom, seconds, animated),
        left = false;
      const around = stands ? order[0]!.place.light : wantedRoom;
      for (const { place, light, leaving } of order) {
        if (go(light, leaving ? around : place.light, seconds, animated && !place.direct)) moving = true;
        else if (leaving) {
          lit.delete(place.key);
          left = true;
        }
      }
      if (left) {
        order = order.filter(({ place }) => lit.has(place.key));
        wides = order.filter(({ place }) => !place.module).length;
      }
      return moving;
    },
    roomSeen: () => room.value >= DARK,
    follow(camera) {
      let count = 0;
      for (const {
        place: { object, center, half, soft = EDGE_MM },
        light,
      } of order) {
        if (count === MOST_PLACES) break;
        toMiddle.makeTranslation(-center.x, -center.y, -center.z);
        attentionValues.attentionPlaces[count]!.copy(object.matrixWorld).invert().premultiply(toMiddle);
        attentionValues.attentionBoxes[count]!.set(half.x, half.y, half.z, light.value);
        attentionValues.attentionEdges[count]!.setX(Math.max(soft, 0.01));
        count += 1;
      }
      attentionValues.attentionView[0]!.multiplyMatrices(camera.matrixWorld, camera.projectionMatrixInverse);
      // In its own light the studio is drawn without any of this, exactly as it is.
      attentionValues.attentionRoom[0]!.set(room.value, count, isPlain() ? 0 : 1, wides);
    },
  };
}
