import { useImperativeHandle, useRef, type Ref } from 'react';
import type { CaptionText } from '../darkroom/caption.ts';
import type { Place, Shot } from '../darkroom/darkroom.ts';
import type { Size } from '../studio/formats.ts';
import type { PhotoStudio } from '../studio/photoStudio.ts';
import { useFrameGestures } from './useFrameGestures.ts';
import { useFrameLayout } from './useFrameLayout.ts';
import { usePictureLoop } from './usePictureLoop.ts';

/** What there is to see: a photo being set up, or a film running. */
export type Picture = {
  /** The picture at this moment of the clock, and whether another one follows by itself. Null keeps what is shown. */
  frame(
    now: number,
    shown: Size,
  ): { shot: Shot; words: (CaptionText & { opacity: number }) | null; again: boolean } | null;
  /** The size the picture is drawn at where that is less than the window has, and its words are written at. */
  size?: Size;
  /** The camera has come to rest after being moved. Resolves once the picture can be drawn better. */
  rest?(shown: Size): Promise<void>;
};
/** What a pointer does in the picture. */
export type Hand = {
  click(x: number, y: number, frame: Size): void;
  drag?(dx: number, dy: number, pans: boolean, frame: Size): void;
  wheel?(amount: number): void;
};

export type ViewfinderHandle = {
  /** Something in the picture has changed. */
  refresh(): void;
  /** Shows the last finished picture instead, while others are being taken. */
  showFinished(): void;
};
type Props = {
  ref: Ref<ViewfinderHandle>;
  studio: PhotoStudio;
  picture: Picture;
  hand: Hand;
  aspect: number;
  /** Whether only the picture is shown, up to the edges of the window. */ bare: boolean;
  settingsShown: boolean;
  busy: boolean;
};

/** The live picture. */
export function Viewfinder({ ref, studio, picture, hand, aspect, bare, settingsShown, busy }: Props) {
  const frame = useRef<HTMLDivElement>(null),
    place = useRef<Place & { window: Size }>(null);
  const latest = useRef({ picture, busy });
  latest.current = { picture, busy };
  const { moved, showFinished } = usePictureLoop(studio, latest, place);
  useImperativeHandle(ref, () => ({ refresh: moved, showFinished }));
  useFrameLayout(frame, place, aspect, bare, settingsShown, moved);
  const gestures = useFrameGestures(frame, place, hand, busy);
  return (
    <div
      ref={frame}
      className="photo-frame"
      data-testid="photo-frame"
      data-busy={busy || undefined}
      data-still={!hand.drag || undefined}
      onContextMenu={event => event.preventDefault()}
      {...gestures}
    />
  );
}
