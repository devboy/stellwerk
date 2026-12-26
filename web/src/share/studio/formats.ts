/** The shapes pictures and films are taken in, with the sizes social networks show them at. */
export type FormatId = '4:5' | '3:4' | '1:1' | '9:16' | '16:9' | '1.91:1';
export type Size = { width: number; height: number };
export type Format = { id: FormatId; use: string; size: Size };

export const FORMATS: readonly Format[] = [
  { id: '4:5', use: 'Post', size: { width: 1080, height: 1350 } },
  { id: '3:4', use: 'Tallest post', size: { width: 1080, height: 1440 } },
  { id: '1:1', use: 'Square', size: { width: 1080, height: 1080 } },
  { id: '9:16', use: 'Story, reel', size: { width: 1080, height: 1920 } },
  { id: '16:9', use: 'Video, desktop', size: { width: 1920, height: 1080 } },
  { id: '1.91:1', use: 'Link preview', size: { width: 1200, height: 630 } },
];
export const FILM_FORMATS: readonly FormatId[] = ['9:16', '4:5', '16:9'];

export const formatOf = (id: FormatId): Format => FORMATS.find(format => format.id === id)!;
export const aspectOf = ({ width, height }: Size) => width / height;

/** How many times larger than the network's own size a picture is rendered. */
export const ENLARGEMENTS = [1, 2, 3] as const;
export type Enlargement = (typeof ENLARGEMENTS)[number];
export const enlarged = ({ width, height }: Size, times: number): Size => ({
  width: width * times,
  height: height * times,
});

/** The largest frame of this shape in a window. What lies beside it on the right stays close, and both together are in the middle. */
export function frameIn(
  window: Size,
  aspect: number,
  room: { edge: number; right: number; bottom: number },
): Size & { left: number; top: number } {
  const free = {
    width: Math.max(1, window.width - 2 * room.edge - room.right),
    height: Math.max(1, window.height - room.edge - room.bottom),
  };
  const width = Math.round(Math.min(free.width, free.height * aspect)),
    height = Math.round(width / aspect);
  return {
    width,
    height,
    left: Math.round((window.width - width - room.right) / 2),
    top: Math.round(room.edge + (free.height - height) / 2),
  };
}
