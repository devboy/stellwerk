/**
 * One size for the whole interface. Everything is designed for a window of 1600 x 1000 and grows with a larger one, though
 * more slowly than the window: the rack gets most of the room. Styles follow by themselves, because the build ties their
 * pixels to the size of the root element; numbers in code use `scaled`. The root element's size is a share of the
 * browser's own text size, so that setting counts on top.
 */
const INTERFACE_SIZES = { small: 0.85, normal: 1, large: 1.18, largest: 1.4 } as const;
export type InterfaceSize = keyof typeof INTERFACE_SIZES;

const DESIGNED_FOR = { width: 1600, height: 1000 };
const GROWTH = 0.72,
  STEP = 0.05,
  ROOT_PX = 16;

export function scaleFor({ width, height }: { width: number; height: number }, size: InterfaceSize = 'normal'): number {
  const window = Math.max(1, Math.min(width / DESIGNED_FOR.width, height / DESIGNED_FOR.height)) ** GROWTH;
  return Math.round((window * INTERFACE_SIZES[size]) / STEP) * STEP;
}

let current = 1;
const listeners = new Set<() => void>();

/** How large the interface is right now, 1 in a window of 1600 x 1000. */
export const interfaceScale = () => current;
/** A length of the design in pixels of the page. */
export const scaled = (px: number) => px * current;
/** The same as a style value that keeps following. */
export const following = (px: number) => `${px / ROOT_PX}rem`;

/** Tells when the interface changes its size. Returns how to stop. */
export function onInterfaceScale(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** Keeps the interface at the right size for the window. Returns how to stop. */
export function followWindow(size: InterfaceSize): () => void {
  const root = document.documentElement;
  const fit = () => {
    root.style.fontSize = `${scaleFor({ width: window.innerWidth, height: window.innerHeight }, size) * 100}%`;
    const next = parseFloat(getComputedStyle(root).fontSize) / ROOT_PX;
    if (next === current) return;
    current = next;
    for (const listener of listeners) listener();
  };
  fit();
  window.addEventListener('resize', fit);
  return () => window.removeEventListener('resize', fit);
}
