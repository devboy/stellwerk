/** Panel photographs that are to be seen but have not been read yet. */
let pending = 0;

/** Counts one until the returned function is called. */
export function photoPending(): () => void {
  pending += 1;
  let counted = true;
  return () => {
    if (counted) pending -= 1;
    counted = false;
  };
}

export const photosReady = () => pending === 0;
