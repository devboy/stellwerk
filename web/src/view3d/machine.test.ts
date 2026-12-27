import assert from 'node:assert/strict';
import test from 'node:test';
import { judge } from './machine.ts';

const chip = { context: true, renderer: 'ANGLE (Apple, ANGLE Metal Renderer: Apple M1 Max)', drawMs: 4 };

test('a graphics chip is fine, also while its first frames are quick', () => {
  assert.equal(judge(chip), 'fine');
  assert.equal(judge({ ...chip, renderer: 'Intel(R) HD Graphics 4000', drawMs: 45, frameMs: [33, 50, 400] }), 'fine');
});

test('drawing on the processor is slow by its name, however quick the probe', () => {
  for (const renderer of [
    'ANGLE (Google, Vulkan 1.3.0 (SwiftShader Device (LLVM 10.0.0)), SwiftShader driver)',
    'llvmpipe (LLVM 15.0.7, 256 bits)',
    'ANGLE (Microsoft, Microsoft Basic Render Driver Direct3D11)',
  ])
    assert.equal(judge({ ...chip, renderer }), 'slow');
});

test('a machine nobody knows is found out by its probe or by its first frames', () => {
  assert.equal(judge({ ...chip, renderer: 'WebKit WebGL', drawMs: 900 }), 'slow');
  assert.equal(judge({ ...chip, frameMs: [900, 800, 1000, 20, 1100] }), 'slow');
});

test('without a context there is no 3D at all', () => {
  assert.equal(judge({ context: false, renderer: '', drawMs: 0 }), 'none');
});
