/**
 * One allowance of waiting for all that is waited for; time spent working in between does not count. Says whether what
 * was waited for came.
 */
export function createPatience(ms: number) {
  let left = ms;
  return async (wait: Promise<unknown>): Promise<boolean> => {
    const began = performance.now();
    let timer: number | undefined;
    const came = await Promise.race([
      wait.then(() => true),
      new Promise<false>(resolve => (timer = window.setTimeout(resolve, left, false))),
    ]);
    clearTimeout(timer);
    left = Math.max(0, left - (performance.now() - began));
    return came;
  };
}
