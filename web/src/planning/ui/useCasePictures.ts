import { useEffect, useState } from 'react';
import type { Case } from '../../generated/contracts';
import { loadPart } from '../../loading/parts';

function address({ width, height, pixels }: { width: number; height: number; pixels: Uint8ClampedArray<ArrayBuffer> }) {
  const canvas = Object.assign(document.createElement('canvas'), { width, height });
  canvas.getContext('2d')!.putImageData(new ImageData(pixels, width, height), 0, 0);
  return canvas.toDataURL();
}

/**
 * Pictures of these cases, to one scale. What draws them is loaded only once they are asked for; null if it can't be.
 */
export function useCasePictures(cases: readonly Case[]): readonly string[] | null {
  const [pictures, setPictures] = useState<readonly string[] | null>([]);
  const shapes = JSON.stringify(cases.map(({ body, banks, rows }) => [body, banks, rows]));
  useEffect(() => {
    let gone = false;
    void loadPart(() => import('../../rack3d/casePictures')).then(drawing => {
      if (!gone) setPictures(drawing && drawing.drawCases(cases).map(address));
    });
    return () => {
      gone = true;
    };
  }, [shapes]);
  return pictures;
}
