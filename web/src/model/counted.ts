/** A number of things, as in "1 module" or "3 cables". */
export const counted = (count: number, one: string) => `${count} ${one}${count === 1 ? '' : 's'}`;
