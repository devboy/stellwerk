import { useEffect, useMemo, useState, type RefObject } from 'react';
import { withFont } from '../../design/canvas.ts';
import { moodOf, type MoodId } from '../studio/moods.ts';
import type { usePhotoStudio } from './usePhotoStudio.ts';
import type { ViewfinderHandle } from './Viewfinder.tsx';

/** Sets the studio up with its light, faceplates and marked cables, and says whether that is done as asked for now. */
export function useArrangedSet(
  studio: ReturnType<typeof usePhotoStudio>,
  mood: MoodId,
  addedPictures: boolean,
  among: ReadonlySet<string> | null,
  viewfinder: RefObject<ViewfinderHandle | null>,
) {
  const [arranged, setArranged] = useState<object | null>(null);
  const arrangement = useMemo(
    () => ({ mood: moodOf(mood), addedPictures, highlighted: among }),
    [mood, addedPictures, among],
  );
  useEffect(() => {
    if (!studio) return;
    let current = true;
    const show = () => {
      if (current) {
        setArranged(arrangement);
        viewfinder.current?.refresh();
      }
    };
    void studio.set.arrange(arrangement).then(() => withFont(show));
    return () => {
      current = false;
    };
  }, [studio, arrangement]);
  return { ready: arranged !== null, current: arranged === arrangement };
}
