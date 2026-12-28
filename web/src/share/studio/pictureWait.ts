/** The wait for a picture of the rack: it is bounded, and what is said meanwhile and after. */

export const NO_PICTURE = 'The picture could not be taken. Try in 3D.';
/** Long enough for a slow computer to open the studio for the first time. */
const BOUND_MS = 120_000;

/** What stands in the place of a picture that is not there as asked for now; null once it is. */
export const pictureStatus = (fresh: boolean, refused: boolean): string | null =>
  fresh ? null : refused ? NO_PICTURE : 'Taking the picture';

/**
 * Runs a job for a picture, and refuses once it has taken too long. The job's signal says when to stop, also when
 * `outer` does.
 */
export async function bounded<Result>(
  job: (signal: AbortSignal) => Promise<Result>,
  outer: AbortSignal,
  boundMs = BOUND_MS,
): Promise<Result> {
  const late = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;
  const refusal = new Promise<never>((_, reject) => {
    timer = setTimeout(() => {
      late.abort();
      reject(new Error(NO_PICTURE));
    }, boundMs);
  });
  try {
    return await Promise.race([job(AbortSignal.any([outer, late.signal])), refusal]);
  } finally {
    clearTimeout(timer);
  }
}
