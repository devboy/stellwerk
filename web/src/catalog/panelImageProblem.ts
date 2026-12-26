import { panelAssetSourceIsValid } from '../model/libraryDraft.ts';
import type { Source } from '../generated/contracts.ts';

export type PictureState = {
  /** A file was picked and not taken over. */
  waiting: boolean;
  /** The draft has a picture, or a file was picked. */
  picture: boolean;
  /** The source of the picture the draft has, or null without one. */
  source: Source | null;
  /** Something was entered to fit the picture. */
  fitting: boolean;
  /** What was entered makes sense. */
  fits: boolean;
  anchorsFit: boolean;
  /** The picture was made with the fitting as entered. */
  applied: boolean;
};

export const SOURCE_PROBLEM =
  'The source has to be a web address (http or https). Leave it empty if you do not know it.';

/** Why the picture keeps the module from being saved, or null. */
export function panelImageProblem({
  waiting,
  picture,
  source,
  fitting,
  fits,
  anchorsFit,
  applied,
}: PictureState): string | null {
  if (waiting) return 'Use the picture you chose, or cancel it, before saving.';
  if (source && !panelAssetSourceIsValid(source)) return SOURCE_PROBLEM;
  if (!fitting || !picture) return null;
  if (!fits) return 'Correct how the picture is fitted to the panel: its size, the part to cut out, or its place.';
  if (!anchorsFit)
    return 'Some jacks or controls lie outside the picture’s place on the panel. Move them onto it first.';
  return applied
    ? null
    : 'Press “Use this picture” to apply the fitting. Choose the file again if it is no longer there.';
}
