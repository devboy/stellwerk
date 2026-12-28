import type { CSSProperties } from 'react';
import { useGear } from '../../client/gear.ts';
import { gearFace } from '../../hardware/gearFace.ts';
import { Thumbnail } from './Thumbnail.tsx';
import './ui.css';

/** Three of the shipped devices whose shapes tell what a desk of devices holds. */
const SHOWN = ['elektron/octatrack-mkii', 'roland/tr-1000', '1010music/blackbox'];

/** A few devices side by side, seen from above and to one scale. */
export function DeviceFaces() {
  const gear = useGear(true);
  return (
    <span className="device-faces">
      {SHOWN.map(id => {
        const device = gear.find(item => item.id === id);
        return (
          device && (
            <span key={id} style={{ '--width': device.body.widthMm } as CSSProperties}>
              <Thumbnail definition={gearFace(device, 'top')} />
            </span>
          )
        );
      })}
    </span>
  );
}
