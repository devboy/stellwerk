/** Between a tilt and the angle from the table. Rounded, because 90 - (90 - 45.1) is not quite 45.1. */
export const fromTable = (tiltDeg: number) => Number((90 - tiltDeg).toFixed(6));
