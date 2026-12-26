import * as THREE from 'three';

/**
 * Most lamps of the room only graze its walls, and nothing in the middle of it gets any of their light. So the rack, the
 * desk and whatever is carried around leave them out instead of finding that out again for every pixel.
 */
const AT_THE_WALLS = 'AT_THE_WALLS';
/** The spotlights that shine into the room. They have to be built first; those for the walls follow. */
const LAMPS_FOR_ALL = 2;

const chunks = THREE.ShaderChunk,
  loop = 'for ( int i = 0; i < NUM_SPOT_LIGHTS; i ++ ) {',
  end = /\}\s*#pragma unroll_loop_end\s*#endif\s*#if \( NUM_DIR_LIGHTS > 0 \)/;
chunks.lights_fragment_begin = chunks.lights_fragment_begin
  .replace(loop, `${loop}\n#if defined( ${AT_THE_WALLS} ) || UNROLLED_LOOP_INDEX < ${LAMPS_FOR_ALL}`)
  .replace(end, rest => `#endif\n${rest}`);

/** Lets everything in an object be lit by the lamps at the walls, too. Belongs before it is first drawn. */
export function litAtTheWalls(object: THREE.Object3D) {
  object.traverse(child => {
    if (!(child instanceof THREE.Mesh)) return;
    for (const material of [child.material].flat() as (THREE.Material & { defines?: Record<string, string> })[])
      material.defines = { ...material.defines, [AT_THE_WALLS]: '' };
  });
}
