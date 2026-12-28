/**
 * The drawings of a desk, a rack and a device, on the grid of the other icons. Told apart by their outline: open below, a
 * square of modules, a slanted box.
 */
export const KIND_DRAWINGS = {
  desk: 'M2 5.5h16v3H2zM4 8.5v8M16 8.5v8',
  rack: 'M2.5 3.5h15v13h-15zM7.5 3.5v13M12.5 3.5v13',
  device: 'M5 4.5h10l3 11H2zM7.75 12.25a2.25 2.25 0 1 0 0-4.5 2.25 2.25 0 0 0 0 4.5zM12.5 10h2',
} as const;

/** A desk and what stands on it. Each has one drawing, wherever it is named. */
export type Kind = keyof typeof KIND_DRAWINGS;
