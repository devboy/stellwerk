/** Work of several stored steps: if it doesn't come through, what was done of it is taken back, the last first. */
export async function allOrNothing(work: (did: (back: () => unknown) => void) => Promise<boolean>): Promise<boolean> {
  const done: (() => unknown)[] = [];
  let through = false;
  try {
    through = await work(back => void done.push(back));
  } finally {
    if (!through) for (const back of done.reverse()) await back();
  }
  return through;
}
