/** Resolves once the GPU has finished everything asked of it so far, without holding up the main thread meanwhile. */
export function gpuCaughtUp(gl: WebGL2RenderingContext): Promise<void> {
  const fence = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
  gl.flush();
  const channel = new MessageChannel();
  const started = performance.now();
  return new Promise(resolve => {
    const poll = () => {
      if (fence && !gl.isContextLost() && gl.getSyncParameter(fence, gl.SYNC_STATUS) !== gl.SIGNALED) {
        if (performance.now() - started < 4) channel.port2.postMessage(null);
        else setTimeout(poll, 4);
        return;
      }
      gl.deleteSync(fence);
      channel.port1.close();
      resolve();
    };
    channel.port1.onmessage = poll;
    channel.port2.postMessage(null);
  });
}

/** Tells whether the graphics card has fallen behind. That it still works on the last picture is normal, on the one before it is not. */
export type GpuBacklog = {
  drew(): void;
  /** For how many milliseconds it has been behind, counted from the last turn; -1 if it isn't. */
  behindFor(): number;
  /** Something was handed to it although it may be behind. */
  tookTurn(): void;
};

export function createGpuBacklog(gl: WebGL2RenderingContext): GpuBacklog {
  let last: WebGLSync | null = null,
    before: WebGLSync | null = null,
    since: number | null = null;
  return {
    drew() {
      if (before) gl.deleteSync(before);
      before = last;
      last = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    },
    behindFor() {
      if (!before || gl.isContextLost() || gl.getSyncParameter(before, gl.SYNC_STATUS) === gl.SIGNALED) {
        since = null;
        return -1;
      }
      const now = performance.now();
      return now - (since ??= now);
    },
    tookTurn() {
      since = null;
    },
  };
}
