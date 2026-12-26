import * as THREE from 'three';

/**
 * Values that every material reads and none of them owns, such as where the shadows are. three.js would send them to the
 * graphics card again for each material in each frame; here they lie in one block that all of them look into.
 */
export type SharedValues = {
  /** Sends what has changed since the last time. Belongs before every render. */
  publish(): void;
  dispose(): void;
};

type Value = THREE.Vector4 | THREE.Matrix4;

const values: Value[] = [];
const members: string[] = [];
const chunks = THREE.ShaderChunk as Record<string, string>;
const WHERE = 'shared_values';
/** Goes into every fragment shader that reads shared values, ahead of where it does. */
export const SHARED_VALUES = `#include <${WHERE}>`;

/** Makes values known to all shaders as arrays of the same names. They may be changed at any time, but not replaced. */
export function shareWithMaterials<Shared extends Record<string, readonly THREE.Vector4[] | readonly THREE.Matrix4[]>>(
  shared: Shared,
): Shared {
  for (const [name, elements] of Object.entries(shared)) {
    members.push(`${elements[0] instanceof THREE.Matrix4 ? 'mat4' : 'vec4'} ${name}[ ${elements.length} ];`);
    values.push(...elements);
  }
  // three.js resolves includes when it compiles, by which time everybody has shared theirs.
  chunks[WHERE] =
    `#ifndef SHARED_VALUES\n#define SHARED_VALUES\nlayout( std140 ) uniform SharedValues {\n  ${members.join('\n  ')}\n};\n#endif`;
  return shared;
}

export function createSharedValues(gl: WebGL2RenderingContext): SharedValues {
  const size = values.reduce((sum, value) => sum + (value instanceof THREE.Matrix4 ? 16 : 4), 0);
  const next = new Float32Array(size),
    sent = new Float32Array(size).fill(NaN);
  const buffer = gl.createBuffer();
  gl.bindBuffer(gl.UNIFORM_BUFFER, buffer);
  gl.bufferData(gl.UNIFORM_BUFFER, next.byteLength, gl.DYNAMIC_DRAW);
  // Blocks belong to the first binding point unless a program says otherwise, and nothing else here uses any.
  gl.bindBufferBase(gl.UNIFORM_BUFFER, 0, buffer);
  return {
    publish() {
      let offset = 0;
      for (const value of values) {
        value.toArray(next, offset);
        offset += value instanceof THREE.Matrix4 ? 16 : 4;
      }
      if (next.every((value, index) => value === sent[index])) return;
      sent.set(next);
      gl.bindBuffer(gl.UNIFORM_BUFFER, buffer);
      gl.bufferSubData(gl.UNIFORM_BUFFER, 0, next);
    },
    dispose() {
      gl.deleteBuffer(buffer);
    },
  };
}
