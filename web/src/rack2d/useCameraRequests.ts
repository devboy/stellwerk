import { useEffect, useRef, type RefObject } from 'react';
import { scaled } from '../design/scale';
import type { CameraRequest } from '../views/scene';
import { panBy, type Camera } from './camera';
import { HINTS_PX, openBelow, type CameraFraming } from './cameraFraming';
import type { CameraStore } from './cameraStore';
import { rowBounds } from './carriedModules';
import { union, type RackLayout } from './rackLayout';

const ZOOM_STEP = 1.25,
  PAN_STEP_PX = 90;

/** Does what keys and commands ask of the camera. `fitted` is told when the whole rack is framed. */
export function useCameraRequests(
  store: CameraStore,
  framing: CameraFraming,
  layout: RefObject<RackLayout>,
  fitted: RefObject<Camera | null>,
  animated: boolean,
  request: CameraRequest | undefined,
) {
  // What was asked for while another view was shown was meant for that one.
  const requested = useRef(request?.serial ?? 0);
  /** What was asked to be in the picture last: these modules, or with none the whole rack. */
  const framed = useRef<readonly string[]>([]);
  useEffect(() => {
    if (!request || request.serial === requested.current) return;
    requested.current = request.serial;
    const whole = () => {
      const { focus } = store.stage;
      framed.current = [];
      if (focus) store.flyTo(focus.camera, animated);
      else framing.fly((fitted.current = framing.whole()));
    };
    const around = (instanceIds: readonly string[]) => {
      const found = instanceIds.flatMap(id => layout.current.modules.get(id) ?? []);
      if (!found.length) return false;
      framed.current = instanceIds;
      framing.fly(framing.around(found.reduce(union)));
      return true;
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
      case 'modules':
        around(request.instanceIds);
        return;
      case 'refit':
        if (store.stage.focus || !around(framed.current)) whole();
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
