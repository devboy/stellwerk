import { pictureFrames } from '../frames/pictureFrames.ts';
import { TIMES } from '../design/motion.ts';
import { between, panBy, zoomAt, type Camera, type CloseShot, type Point, type Stage } from './camera.ts';

type Listener = (camera: Camera) => void;

const SETTLE_MS = 140;
const easeOut = (t: number) => 1 - (1 - t) ** 3;

function subscribe(listeners: Set<Listener>, listener: Listener) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/**
 * Holds the camera outside React. Movements are applied at once and shown at most once per frame;
 * `onSettle` reports the camera after it has come to rest, for everything too slow to follow each frame.
 */
export class CameraStore {
  #camera: Camera = { x: 0, y: 0, scale: 1 };
  #settled = this.#camera;
  #stage: Stage = { content: { x: 0, y: 0, width: 1, height: 1 }, view: { width: 0, height: 0 } };
  #frameListeners = new Set<Listener>();
  #settleListeners = new Set<Listener>();
  #frame = 0;
  #settling: ReturnType<typeof setTimeout> | undefined;
  #flight: { from: Camera; to: Camera; start: number } | null = null;
  #measure: (() => Pick<Stage, 'covered' | 'room'>) | undefined;

  /** `measure` says what the camera is held to on the canvas right now. */
  constructor(measure?: () => Pick<Stage, 'covered' | 'room'>) {
    this.#measure = measure;
  }

  get camera() {
    return this.#camera;
  }
  /** The camera as it last came to rest. */
  get settled() {
    return this.#settled;
  }
  /** Where a flight will end, or the camera itself without one. */
  get destination() {
    return this.#flight?.to ?? this.#camera;
  }
  get flying() {
    return !!this.#flight;
  }
  get stage() {
    return this.#stage;
  }
  /** The stage with what lies over the canvas, which is looked at once for every movement. */
  get limits() {
    if (!this.#stage.covered) Object.assign(this.#stage, this.#measure?.());
    return this.#stage;
  }
  setStage({ content, view }: Stage) {
    this.#stage = { content, view, focus: this.#stage.focus };
    this.#show();
  }
  /** Keeps what the user does on this module, or with null on the rack. */
  setFocus(focus: CloseShot | null) {
    this.#stage.focus = focus;
  }

  /** Something came to lie over the canvas or left it: what is drawn under it is measured and drawn anew. */
  coverChanged() {
    this.#stage.covered = undefined;
    this.#show();
  }

  onFrame(listener: Listener) {
    return subscribe(this.#frameListeners, listener);
  }
  onSettle(listener: Listener) {
    return subscribe(this.#settleListeners, listener);
  }

  panBy(dx: number, dy: number) {
    this.jumpTo(panBy(this.#camera, dx, dy, this.limits));
  }
  zoomAt(at: Point, factor: number) {
    this.jumpTo(zoomAt(this.#camera, at, factor, this.limits));
  }
  jumpTo(camera: Camera) {
    this.#flight = null;
    this.#camera = camera;
    this.#show();
  }

  flyTo(to: Camera, animated: boolean) {
    if (!animated) {
      this.jumpTo(to);
      return;
    }
    this.#flight = { from: this.#camera, to, start: performance.now() };
    this.#show();
  }

  /** Shows the camera right now instead of with the next frame, for changes that must not be seen one frame late. */
  flush() {
    pictureFrames.cancel(this.#frame);
    this.#frame = 0;
    for (const listener of this.#frameListeners) listener(this.#camera);
    if (this.#flight) this.#show();
    else this.#settle();
  }

  dispose() {
    pictureFrames.cancel(this.#frame);
    this.#frame = 0;
    clearTimeout(this.#settling);
  }

  #show() {
    if (!this.#frame) this.#frame = pictureFrames.request(this.#tick);
  }

  #settle = () => {
    clearTimeout(this.#settling);
    this.#settled = this.#camera;
    this.#stage.covered = undefined;
    for (const listener of this.#settleListeners) listener(this.#camera);
  };

  #tick = (now: number) => {
    this.#frame = 0;
    if (this.#flight) {
      const { from, to, start } = this.#flight,
        progress = Math.max(0, Math.min(1, (now - start) / TIMES.move));
      this.#camera = between(from, to, easeOut(progress));
      if (progress >= 1) this.#flight = null;
      else this.#show();
    }
    for (const listener of this.#frameListeners) listener(this.#camera);
    clearTimeout(this.#settling);
    this.#settling = setTimeout(this.#settle, SETTLE_MS);
  };
}
