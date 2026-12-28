import { HintLine } from '../../design';
import { PhotoBar, PhotoSettings } from './PhotoControls.tsx';
import { TimeBar } from './TimeBar.tsx';
import { useLive, type Live } from './live.ts';
import { usePhotoMode, type PhotoMode as Mode } from './usePhotoMode.ts';
import type { RackInView, Workbench } from '../../workbench/api.ts';
import { Viewfinder, type Picture } from './Viewfinder.tsx';
import './share.css';

/** While a film is being set up, the last picture stays. */
const NOTHING_YET: Picture = { frame: () => null };

type Props = { workbench: Workbench; rack: RackInView | null; live: Live<Mode> };

/** The rack, or the desk without one, in a large frame with a few words below it. More can be set beside it, and one key leaves only the picture. */
export default function PhotoMode({ workbench, rack, live }: Props) {
  const mode = usePhotoMode(workbench, rack);
  useLive(live, mode);
  const { studio, ready, bare, more, work, viewfinder, settings, aspect, picture, hand, transport } = mode;
  if (!studio || !hand)
    return (
      <div className="photo photo--opening k-ui" role="status">
        <p>Setting up the camera</p>
      </div>
    );
  const film = settings.kind === 'film';
  return (
    <div
      className="photo k-ui"
      data-ready={ready || undefined}
      data-film={film || undefined}
      role="dialog"
      aria-label="Photo mode"
    >
      <Viewfinder
        ref={viewfinder}
        studio={studio}
        picture={picture ?? NOTHING_YET}
        hand={hand}
        aspect={aspect}
        bare={bare}
        settingsShown={more && !work && !bare}
        busy={work !== null || !ready}
      />
      {bare ? (
        <div className="photo-bare">
          <HintLine
            hints={[{ id: 'controls', keys: ['H'], label: 'Show the controls', run: () => mode.setBare(false) }]}
          />
        </div>
      ) : (
        <>
          {more && !work && <PhotoSettings mode={mode} />}
          <div className="photo-foot">
            {film && !work && <TimeBar transport={transport} />}
            <PhotoBar mode={mode} />
          </div>
        </>
      )}
    </div>
  );
}
