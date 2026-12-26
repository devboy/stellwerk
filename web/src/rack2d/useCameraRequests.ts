import { useEffect, useRef, type RefObject } from 'react';
import { scaled } from '../design/scale';
import type { CameraRequest } from '../views/scene';
import { panBy, type Bounds, type Camera } from './camera';
import { HINTS_PX, openBelow, type CameraFraming, type Framed } from './cameraFraming';
import type { CameraStore } from './cameraStore';
import { rowBounds } from './carriedModules';
import type { RackLayout } from './rackLayout';

const ZOOM_STEP = 1.25,
  PAN_STEP_PX = 90;

/** Does what keys and commands ask of the camera. `framed` is told what the camera is put around. */
export function useCameraRequests(
  store: CameraStore,
  framing: CameraFraming,
  layout: RefObject<RackLayout>,
  framed: RefObject<Framed | null>,
  animated: boolean,
  request: CameraRequest | undefined,
) {
  // What was asked for while another view was shown was meant for that one.
  const requested = useRef(request?.serial ?? 0);
  useEffect(() => {
    if (!request || request.serial === requested.current) return;
    requested.current = request.serial;
    const put = (instanceIds: readonly string[]) => {
      framed.current = framing.shot(instanceIds);
      framing.fly(framed.current.camera);
    };
    const whole = () => {
      const { focus } = store.stage;
      if (focus) store.flyTo(focus.camera, animated);
      else put([]);
    };
    const over = (bounds: Bounds) => {
      framed.current = { instanceIds: [], camera: framing.over(bounds) };
      framing.fly(framed.current.camera);
    };
    switch (request.to) {
      case 'closer':
      case 'further':
        framing.zoomBy(request.to === 'closer' ? ZOOM_STEP : 1 / ZOOM_STEP);
        return;
      case 'left':
      case 'right':
      case 'up':
      case 'down': {
        const by = { left: [1, 0], right: [-1, 0], up: [0, 1], down: [0, -1] }[request.to];
        store.flyTo(panBy(store.destination, by[0]! * PAN_STEP_PX, by[1]! * PAN_STEP_PX, store.limits), animated);
        return;
      }
      case 'rack':
        // On a desk the rack is one of several things.
        if (store.stage.focus) whole();
        else over(layout.current.home);
        return;
      case 'desk':
        over(layout.current.content);
        return;
      case 'thing': {
        const bounds = layout.current.things?.get(request.thing);
        if (bounds) over(bounds);
        return;
      }
      case 'modules':
        if (request.instanceIds.some(id => layout.current.modules.has(id))) put(request.instanceIds);
        return;
      case 'actual':
        if (store.stage.focus) return whole();
        framing.zoomBy(1 / store.destination.scale);
        return;
      case 'stretch': {
        const bounds = rowBounds(layout.current, request),
          {
            destination,
            stage: { view },
          } = store;
        if (!bounds) return;
        const left = bounds.x * destination.scale + destination.x,
          top = bounds.y * destination.scale + destination.y;
        if (
          left >= 0 &&
          top >= openBelow(store.limits) &&
          left + bounds.width * destination.scale <= view.width &&
          top + bounds.height * destination.scale <= view.height - scaled(HINTS_PX)
        )
          return;
        whole();
        return;
      }
      default:
        whole();
    }
  }, [request?.serial, layout.current]);
}
