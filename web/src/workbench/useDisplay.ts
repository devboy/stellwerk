import { useCallback, useEffect } from 'react';
import { setMotion, type InterfaceSize } from '../design';
import type { FrameRate } from '../frames/pace';
import { pictureFrames } from '../frames/pictureFrames';
import type { Sharpness } from '../rack3d/sharpness';
import { useSoundSwitch } from '../sound';
import { studioGate, useStudioHeld, useStudioSeen } from '../view3d/studioGate';
import type { CablesShown } from '../views/scene';
import type { View } from './api';
import { usePreference } from '../client/preferences';
import { LESS_MOTION, SMALL_TOUCH, useMedia } from './useMedia';

export const useInterfaceSize = () => usePreference<InterfaceSize>('interfaceSize', 'normal');

/** How the rack is shown. Every one of these is the user's own choice for this browser and changes nothing in the project. */
export function useDisplay() {
  const [chosenView, chooseView] = usePreference<View>('view', '3D');
  const held = useStudioHeld(),
    // A picture framed in the 3D view shows that one while it is made, whatever was chosen.
    view: View = useStudioSeen() ? '3D' : held ? '2D' : chosenView;
  const setView = useCallback(
    (next: View) => {
      if (next === '3D') studioGate.open();
      chooseView(next);
    },
    [chooseView],
  );
  const [cablesShown, setCablesShown] = usePreference<CablesShown>('cables', 'all');
  const [animations, setAnimations] = usePreference('animations', true);
  const [studioEnvironment, setStudioEnvironment] = usePreference('studioEnvironment', true);
  const [faceplateOpacity, setFaceplateOpacity] = usePreference('faceplateOpacity', 1);
  const [showRulers, setShowRulers] = usePreference('rulers', true);
  const [sharpness, setSharpness] = usePreference<Sharpness>('sharpness3D', 'full');
  const [frameRate, setFrameRate] = usePreference<FrameRate>('frameRate', 'steady');
  const [meter, setMeter] = usePreference('performanceMeter', false);
  const [sounds, setSounds] = useSoundSwitch();
  const [size, setSize] = useInterfaceSize();
  const lookOnly = useMedia(SMALL_TOUCH),
    lessMotion = useMedia(LESS_MOTION);
  useEffect(() => setMotion(animations), [animations]);
  useEffect(() => {
    pictureFrames.setRate(frameRate);
  }, [frameRate]);
  return {
    view,
    setView,
    /** 3D was asked for, and this computer is too slow for it. */
    flatForSpeed: held === 'slow' && chosenView === '3D',
    cablesShown,
    setCablesShown,
    animations,
    setAnimations,
    studioEnvironment,
    setStudioEnvironment,
    faceplateOpacity,
    setFaceplateOpacity,
    showRulers,
    setShowRulers,
    sharpness,
    setSharpness,
    frameRate,
    setFrameRate,
    meter,
    setMeter,
    sounds,
    setSounds,
    size,
    setSize,
    /** A phone: the rack is only looked at. */
    lookOnly,
    /** The system asks for less motion and the animations are on all the same, as they are by default. */
    movesAgainstWish: lessMotion && animations,
  };
}
export type Display = ReturnType<typeof useDisplay>;
