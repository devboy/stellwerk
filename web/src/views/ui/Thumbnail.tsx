import type { Definition } from '../../generated/contracts';
import { panelImageURL } from '../../client/assetURL';
import { HP_MM } from '../../generated/contracts.ts';
import { useAskingAgain } from '../useAskingAgain.ts';
import './ui.css';

/** The module's faceplate. Its jacks and controls are drawn underneath, for modules without a picture and until it has loaded. */
export function Thumbnail({ definition, turned = false }: { definition: Definition; turned?: boolean }) {
  const url = panelImageURL(definition, 1),
    width = definition.hp * HP_MM,
    height = definition.panelHeightMm,
    again = useAskingAgain();
  return (
    <span
      className="thumbnail"
      data-turned={turned || undefined}
      data-missing={definition.standIn || undefined}
      style={{ aspectRatio: `${width} / ${height}` }}
      aria-hidden="true"
    >
      <svg viewBox={`0 0 ${width} ${height}`}>
        <rect width={width} height={height} />
        {[...definition.ports, ...definition.controls].map(({ id, xMm, yMm }) => (
          <circle key={id} cx={xMm} cy={yMm} r="3" />
        ))}
      </svg>
      {url && <img key={again.attempt} src={url} alt="" loading="lazy" onError={again.failed} />}
    </span>
  );
}
