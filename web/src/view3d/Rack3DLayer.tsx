import { askForReload, loadPart } from '../loading/parts';
import { unheard } from '../views/scene';
import { useEffect, useRef, useState, type ComponentType, type ReactNode } from 'react';
import { Button } from '../design';
import { useFolding } from '../spatial/flat/useFolding';
import { endStartScreen, startProgress } from '../startScreen';
import type { Scene3DProps } from '../rack3d/view/updates';
import type { RackScene } from '../rack3d/rackScene';
import type { Rack3DProps } from './Rack3D';
import type { Sharpness } from '../rack3d/sharpness';
import { probeGraphics } from './graphicsProbe';
import { studioGate, useStudioBorrowed, useStudioHeld } from './studioGate';
import { useFirstFrames } from './useFirstFrames';
import { OpeningWayOut } from './OpeningWayOut';
import './rack3dLayer.css';

const HINT_AFTER_MS = 1000;
const IDLE_TIMEOUT_MS = 1500;

function Notice({ title, text, action, onAction }: { title: string; text: string; action: string; onAction(): void }) {
  return (
    <div className="rack3d-layer__notice k-solid k-ui" role="alert">
      <p className="k-heading">{title}</p>
      <p>{text}</p>
      <Button look="main" onClick={onAction}>
        {action}
      </Button>
    </div>
  );
}

/** Says how far the 3D view is, but only if there is a wait worth mentioning, and offers to leave it. */
function LoadingHint({ fraction, atOnce }: { fraction: number; atOnce: boolean }) {
  const [due, setDue] = useState(atOnce);
  useEffect(() => {
    const timer = window.setTimeout(() => setDue(true), HINT_AFTER_MS);
    return () => window.clearTimeout(timer);
  }, []);
  if (!due) return null;
  return (
    <div className="rack3d-layer__hint k-solid k-ui" role="status">
      Loading the studio…
      <progress max={1} value={fraction} />
      <Button onClick={studioGate.leave}>Stay in 2D</Button>
    </div>
  );
}

/**
 * Whether the studio may be built: not while it is held back, and only once what says that it is coming has been painted,
 * as building it can keep the page from painting for a long time.
 */
function useAfterPaint(held: boolean, atOnce: boolean) {
  const [painted, setPainted] = useState(atOnce);
  useEffect(() => {
    if (held) {
      setPainted(false);
      return;
    }
    let request = requestAnimationFrame(() => {
      request = requestAnimationFrame(() => setPainted(true));
    });
    return () => cancelAnimationFrame(request);
  }, [held]);
  return painted && !held;
}

export type Rack3DLayerProps = Scene3DProps & {
  visible: boolean;
  sharpness: Sharpness;
  performanceMeter: boolean;
  onUnavailable(): void;
  /** Shown in place of the 3D view until that has something to show. */
  children: ReactNode;
};

/**
 * The 3D view as a layer over the 2D one. It loads in the background once the page is idle, takes over with a short
 * fade when its first picture is complete, and is kept when hidden. A page that opens in 3D stays dark until then.
 * Once it is there, the rack folds out from one view into the other.
 */
export function Rack3DLayer({ visible, performanceMeter, onUnavailable, children, ...scene }: Rack3DLayerProps) {
  const [View, setView] = useState<ComponentType<Rack3DProps> | null>(null);
  const [wanted, setWanted] = useState(visible);
  const [progress, setProgress] = useState(0);
  const [problem, setProblem] = useState<'outdated' | 'failed' | null>(null);
  const [attempt, setAttempt] = useState(0),
    [opening, setOpening] = useState(visible);
  /** A borrowed studio is built also where the view is kept flat, and stays unseen there. */
  const shut = useStudioHeld(),
    borrowed = useStudioBorrowed(),
    held = borrowed ? null : shut,
    mayBuild = useAfterPaint(!!held, visible || borrowed),
    // Somebody who was shown the flat view for this computer's sake waits long for the other.
    wasHeld = useRef(false);
  wasHeld.current ||= !!held;
  useEffect(() => {
    if (!wanted || held) return;
    // Not React.lazy: that holds back what it loaded for 300 ms.
    let current = true;
    Promise.all([
      loadPart(() => import('./Rack3D')),
      probeGraphics().then(found => {
        if (found) studioGate.learn(found);
      }),
    ])
      .then(([part]) => {
        if (!current) return;
        if (part) setView(() => part.Rack3D);
        else setProblem('outdated');
      })
      .catch(error => {
        console.error(error);
        if (current) setProblem('outdated');
      });
    return () => {
      current = false;
    };
  }, [wanted, held]);
  useEffect(() => {
    if (held) setProgress(0);
  }, [held]);
  useEffect(() => {
    if (wanted) return;
    if (visible || borrowed) {
      setWanted(true);
      return;
    }
    const start = () => setWanted(true);
    if (!('requestIdleCallback' in window)) {
      const timer = setTimeout(start, 300);
      return () => clearTimeout(timer);
    }
    const request = requestIdleCallback(start, { timeout: IDLE_TIMEOUT_MS });
    return () => cancelIdleCallback(request);
  }, [visible, borrowed, wanted]);

  const ready = progress >= 1 && !problem && !held,
    three = useRef<RackScene | null>(null);
  const phase = useFolding(
    visible ? 'rack' : 'plan',
    ready && scene.animations && !!scene.rack && !scene.rack.focusedId && !scene.rack.modulesInHand,
    ready,
    () => three.current,
  );
  const shown = phase !== 'plan' && ready,
    folding = shown && phase === 'folding',
    changing = shown && phase === 'changing';
  useEffect(() => {
    if (shown || !visible || problem) setOpening(false);
  }, [shown, visible, problem]);
  useEffect(() => {
    if (!opening) endStartScreen();
  }, [opening]);
  useFirstFrames(shown, frameMs => studioGate.learn({ frameMs }));
  // Until the first picture there is nothing the controls could be about. Keys work all the time.
  useEffect(() => {
    document.documentElement.toggleAttribute('data-opening', opening);
  }, [opening]);
  const retry = () => {
    setProblem(null);
    setProgress(0);
    setAttempt(count => count + 1);
  };
  return (
    <>
      {(!shown || folding || changing) && !opening && (
        <div className="rack3d-layer__below" inert={visible || folding || changing}>
          {children}
        </div>
      )}
      {View && mayBuild && (
        <div
          className={`rack3d-layer${shown ? ' rack3d-layer--shown' : ''}`}
          // Its first picture is complete, so its workers and files have come.
          data-ready={ready || undefined}
          data-folding={folding || undefined}
          inert={!shown || folding || changing}
        >
          <View
            key={attempt}
            {...scene}
            rack={unheard(scene.rack, visible)}
            active={visible || folding}
            onScene3D={next => {
              three.current = next;
              scene.onScene3D(next);
            }}
            performanceMeter={performanceMeter}
            onUnavailable={onUnavailable}
            onProgress={fraction => {
              setProgress(fraction);
              startProgress(fraction);
            }}
            onOutdated={() => setProblem('outdated')}
            onFailure={() => setProblem('failed')}
            onContextRestored={retry}
          />
        </div>
      )}
      {visible && problem === 'outdated' && (
        <Notice
          title="New version available"
          text="Reload the page to use the 3D view."
          action="Reload"
          onAction={askForReload}
        />
      )}
      {visible && problem === 'failed' && (
        <Notice
          title="The 3D view could not be set up"
          text="Your project is not affected."
          action="Try again"
          onAction={retry}
        />
      )}
      {opening && <OpeningWayOut />}
      {/* While the page opens, the start screen says how far it is. */}
      {visible && !shown && !problem && !opening && <LoadingHint fraction={progress} atOnce={wasHeld.current} />}
    </>
  );
}
