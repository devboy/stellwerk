/** Measures how long the GPU spends on a stretch of work. Results arrive a few frames late. */
export type GpuTimer = {
  measure(work: () => void): void;
  /** The latest result in milliseconds; null if there is none or this browser cannot tell. */
  latest(): number | null;
  dispose(): void;
};

type TimerExtension = { TIME_ELAPSED_EXT: number; GPU_DISJOINT_EXT: number };

export function createGpuTimer(gl: WebGL2RenderingContext): GpuTimer {
  const extension = gl.getExtension('EXT_disjoint_timer_query_webgl2') as TimerExtension | null;
  const pending: WebGLQuery[] = [];
  let latest: number | null = null;
  const collect = () => {
    while (pending[0] && gl.getQueryParameter(pending[0], gl.QUERY_RESULT_AVAILABLE)) {
      const query = pending.shift()!;
      if (!gl.getParameter(extension!.GPU_DISJOINT_EXT)) latest = gl.getQueryParameter(query, gl.QUERY_RESULT) / 1e6;
      gl.deleteQuery(query);
    }
  };
  return {
    measure(work) {
      if (!extension) {
        work();
        return;
      }
      collect();
      const query = gl.createQuery();
      gl.beginQuery(extension.TIME_ELAPSED_EXT, query);
      work();
      gl.endQuery(extension.TIME_ELAPSED_EXT);
      pending.push(query);
    },
    latest: () => latest,
    dispose() {
      pending.splice(0).forEach(query => gl.deleteQuery(query));
    },
  };
}
