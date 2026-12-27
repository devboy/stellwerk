/** All wordings a line holds room for: the same whichever of them is said, so its height is too. */
export const roomFor = (now: string, every: readonly string[]): readonly string[] => [...new Set([...every, now])];
