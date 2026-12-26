/** The prepared shots in the order of their number keys. Where the camera stands for each is in `shots.ts`. */
export const SHOT_LIST = [
  { id: 'hero', name: 'Hero' },
  { id: 'front', name: 'Front' },
  { id: 'cables', name: 'Cables' },
  { id: 'low', name: 'Table' },
  { id: 'along', name: 'Along' },
  { id: 'module', name: 'Module' },
  { id: 'above', name: 'Above' },
  { id: 'studio', name: 'Room' },
] as const;
export type ShotId = (typeof SHOT_LIST)[number]['id'];
