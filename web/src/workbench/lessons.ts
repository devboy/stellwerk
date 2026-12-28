/** What the first line teaches a newcomer, one step at a time. */
export type Lesson = 'look' | 'cable' | 'zoom' | 'sound' | 'module' | 'desk';
/** What someone has done that bears on it. `went-on` is taking something else in hand or opening a sheet. */
export type Deed = 'looked' | 'took-cable' | 'zoomed' | 'plugged' | 'went-on' | 'added' | 'chose-sound' | 'closed';
export type Progress = {
  learnt: readonly Lesson[];
  /** A first cable is in, so sound has something to be about. */ plugged: boolean;
  closed: boolean;
};

export const START: Progress = { learnt: [], plugged: false, closed: false };

const TEACHES: Record<Exclude<Deed, 'plugged' | 'went-on' | 'closed'>, readonly Lesson[]> = {
  looked: ['look'],
  // Who does the next thing has no need of the one before.
  'took-cable': ['look', 'cable'],
  zoomed: ['look', 'zoom'],
  added: ['look', 'module'],
  'chose-sound': ['sound'],
};

/** The progress after this; the same object if it teaches nothing new. */
export function after(progress: Progress, deed: Deed): Progress {
  if (progress.closed) return progress;
  if (deed === 'closed') return { ...progress, closed: true };
  if (deed === 'plugged') return progress.plugged ? progress : { ...progress, plugged: true };
  // The offer of sound is made once: whoever goes on has seen it.
  // So is the word about the desk, which comes after the first module.
  const passed: Lesson[] = [
    ...(progress.plugged ? ['sound' as const] : []),
    ...(progress.learnt.includes('module') ? ['desk' as const] : []),
  ];
  const taught = deed === 'went-on' ? passed : TEACHES[deed];
  const news = taught.filter(lesson => !progress.learnt.includes(lesson));
  return news.length ? { ...progress, learnt: [...progress.learnt, ...news] } : progress;
}

/**
 * What to say now, or null when there is nothing left to say. In an empty rack only adding a module makes sense, and only
 * the `flat` view has its zoom to tell about: it moves where the 3D view comes closer.
 */
export function lessonNow(
  { learnt, plugged, closed }: Progress,
  soundOn: boolean,
  empty = false,
  flat = false,
): Lesson | null {
  if (closed) return null;
  if (empty) return learnt.includes('module') ? null : 'module';
  if (!learnt.includes('look')) return 'look';
  if (!learnt.includes('cable')) return 'cable';
  if (flat && !learnt.includes('zoom')) return 'zoom';
  if (plugged && !soundOn && !learnt.includes('sound')) return 'sound';
  if (!learnt.includes('module')) return 'module';
  return learnt.includes('desk') ? null : 'desk';
}
