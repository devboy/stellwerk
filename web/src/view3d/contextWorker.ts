// Makes one graphics context, tries it out on something small and says what it found; see `probeGraphics`.
import type { GraphicsSignals } from './machine';

/** Large and long enough that drawing on the processor shows: some ten million steps. */
const SIZE = 512,
  STEPS = 48;
const VERTEX = `#version 300 es
void main() { gl_Position = vec4(vec2(gl_VertexID & 1, gl_VertexID >> 1) * 4.0 - 1.0, 0.0, 1.0); }`;
const FRAGMENT = `#version 300 es
precision highp float;
out vec4 color;
void main() {
  float sum = 0.0;
  for (int step = 0; step < ${STEPS}; step++) sum += sin(gl_FragCoord.x * 0.01 + float(step) + sum);
  color = vec4(fract(sum));
}`;

function probe(): GraphicsSignals {
  const gl = new OffscreenCanvas(SIZE, SIZE).getContext('webgl2');
  if (!gl) return { context: false, renderer: '', drawMs: 0 };
  const named = gl.getExtension('WEBGL_debug_renderer_info'),
    renderer = String(gl.getParameter(named ? named.UNMASKED_RENDERER_WEBGL : gl.RENDERER));
  const started = performance.now(),
    program = gl.createProgram();
  for (const [type, source] of [
    [gl.VERTEX_SHADER, VERTEX],
    [gl.FRAGMENT_SHADER, FRAGMENT],
  ] as const) {
    const shader = gl.createShader(type)!;
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    gl.attachShader(program, shader);
  }
  gl.linkProgram(program);
  gl.useProgram(program);
  gl.drawArrays(gl.TRIANGLES, 0, 3);
  // Waits for the drawing to be done.
  gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(4));
  return { context: true, renderer, drawMs: performance.now() - started };
}

postMessage(probe());
