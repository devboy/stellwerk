import type { ReactNode } from 'react';
import { Button, Choice, Keys, Slider, Swatch, TextField, Toggle } from '../../design';
import { FOCAL_RANGE } from '../darkroom/lens.ts';
import { FILMS } from '../film/films.ts';
import { ENLARGEMENTS, enlarged } from '../studio/formats.ts';
import { MOODS, moodOf } from '../studio/moods.ts';
import { SHOT_LIST } from '../studio/shotList.ts';
import { nearestOpening, OPENINGS, type Highlight } from './photoSettings.ts';
import type { PhotoMode } from './usePhotoMode.ts';

/** Words that can be pressed, for more choices than fit on one line. */
function Words<Value extends string | number>({
  label,
  options,
  value,
  onChoose,
}: {
  label: string;
  value: Value | null;
  options: readonly { value: Value; label: string; color?: string }[];
  onChoose(value: Value): void;
}) {
  return (
    <div className="photo-words" role="group" aria-label={label}>
      {options.map(option => (
        <button
          key={option.value}
          type="button"
          aria-pressed={value === null ? undefined : option.value === value}
          onClick={() => onChoose(option.value)}
        >
          {option.color && <Swatch color={option.color} name="" />}
          {option.label}
        </button>
      ))}
    </div>
  );
}

const timeLeft = (seconds: number) =>
  seconds < 50
    ? `${Math.max(1, Math.round(seconds / 5) * 5)} seconds left`
    : `about ${Math.round(seconds / 60) || 1} min left`;

function Working({
  work: { label, progress, stop },
  onStop,
}: {
  work: NonNullable<PhotoMode['work']>;
  onStop(): void;
}) {
  return (
    <div className="photo-bar photo-bar--working" role="status">
      <strong>{label}</strong>
      <progress max={1} value={progress?.part} aria-label={label} />
      <span>
        {progress
          ? `${Math.floor(progress.part * 100)} %${progress.secondsLeft === null ? '' : `, ${timeLeft(progress.secondsLeft)}`}`
          : 'One moment'}
      </span>
      {stop && (
        <Button keys={['Esc']} onClick={onStop}>
          Stop
        </Button>
      )}
    </div>
  );
}

/** What every picture needs: what to take, in which shape, and the button. */
export function PhotoBar({ mode }: { mode: PhotoMode }) {
  const {
    settings: { kind, format, film },
    change,
    formats,
    work,
    more,
    hasRack,
  } = mode;
  if (work) return <Working work={work} onStop={mode.stop} />;
  const photo = kind === 'photo';
  return (
    <div className="photo-bar" role="toolbar" aria-label="Camera">
      <Button keys={['Esc']} onClick={mode.close}>
        Back
      </Button>
      <Choice
        label="What to make"
        value={kind}
        options={[
          { value: 'photo', label: 'Photo', icon: 'camera' },
          { value: 'film', label: 'Film', icon: 'film' },
        ]}
        onChange={mode.setKind}
      />
      {mode.hasDesk && (
        <Choice
          label="What to show"
          value={mode.settings.of}
          options={[
            { value: 'desk', label: 'Desk' },
            { value: 'rack', label: 'Rack' },
          ]}
          onChange={mode.setOf}
        />
      )}
      {photo ? (
        <Words
          label="Shot"
          value={null}
          options={SHOT_LIST.map(shot => ({
            value: shot.id,
            label: (!hasRack && 'onDesk' in shot && shot.onDesk) || shot.name,
          }))}
          onChoose={mode.shoot}
        />
      ) : (
        <Words
          label="Film"
          value={film}
          options={FILMS.filter(({ needsRack }) => hasRack || !needsRack).map(({ id, name, onDesk }) => ({
            value: id,
            label: (!hasRack && onDesk) || name,
          }))}
          onChoose={mode.setFilm}
        />
      )}
      <Words
        label="Format"
        value={format}
        options={formats.map(id => ({ value: id, label: id }))}
        onChoose={next => change({ format: next })}
      />
      <span className="photo-bar__end">
        <Button keys={['M']} aria-expanded={more} onClick={() => mode.setMore(!more)}>
          More
        </Button>
        <Button look="main" keys={['↵']} onClick={photo ? mode.savePng : mode.makeFilm}>
          {photo ? 'Save' : 'Make the film'}
        </Button>
      </span>
    </div>
  );
}

function Part({
  name,
  keys,
  fact,
  children,
}: {
  name: string;
  keys?: readonly string[];
  fact?: string;
  children: ReactNode;
}) {
  return (
    <section>
      <h3>
        {name}
        {keys && <Keys names={keys} />}
        {fact && <small>{fact}</small>}
      </h3>
      {children}
    </section>
  );
}

/** Everything else, for those who want to set it, as words in the dark beside the picture. */
export function PhotoSettings({ mode }: { mode: PhotoMode }) {
  const { settings, change, lens, tags, size, hasAddedPictures } = mode,
    { kind, mood, highlight, addedPictures, captioned, title, detail, times, film, seconds, soft } = settings;
  const target = enlarged(size, times),
    photo = kind === 'photo',
    opening = OPENINGS.indexOf(nearestOpening(lens.stop));
  return (
    <aside className="photo-settings" aria-label="More settings">
      <Part name="Light" keys={['L']} fact={moodOf(mood).description}>
        <Words
          label="Light"
          value={mood}
          options={MOODS.map(({ id, name }) => ({ value: id, label: name }))}
          onChoose={next => change({ mood: next })}
        />
      </Part>
      {photo ? (
        <Part name="Lens" fact={lens.stop === null ? undefined : 'Click in the picture to focus'}>
          <Slider
            label="Focal length"
            value={Math.log(lens.focalMm)}
            min={Math.log(FOCAL_RANGE.min)}
            max={Math.log(FOCAL_RANGE.max)}
            step={0.005}
            shown={`${Math.round(lens.focalMm)} mm`}
            onChange={value => mode.turnLens({ focalMm: Math.exp(value) })}
          />
          <Slider
            label="Blur"
            value={opening}
            min={0}
            max={OPENINGS.length - 1}
            step={1}
            shown={lens.stop === null ? 'Everything sharp' : `f/${OPENINGS[opening]}`}
            onChange={index => mode.turnLens({ stop: OPENINGS[index]! })}
          />
        </Part>
      ) : (
        <Part name="Film" fact={`${size.width} × ${size.height}, no sound`}>
          <p className="k-small">{FILMS.find(({ id }) => id === film)!.description}</p>
          <Slider
            label="Length"
            value={seconds}
            {...mode.secondsRange}
            step={1}
            shown={`${seconds} s`}
            onChange={mode.setSeconds}
          />
          <Choice
            label="Blur"
            titled
            value={soft ? 'soft' : 'sharp'}
            options={[
              { value: 'sharp', label: 'Everything sharp' },
              { value: 'soft', label: 'Soft background' },
            ]}
            onChange={value => change({ soft: value === 'soft' })}
          />
        </Part>
      )}
      <Part name="Cables" keys={['G']}>
        <Words<Highlight>
          label="Cables"
          value={highlight}
          options={[
            { value: 'all', label: 'All' },
            ...tags.map(({ label, color }, index) => ({ value: index, label, color })),
          ]}
          onChoose={next => change({ highlight: next })}
        />
      </Part>
      <section>
        {hasAddedPictures && (
          <Toggle
            label="Your pictures"
            detail={addedPictures ? 'Pictures you added to modules may belong to others' : 'All faces as drawn'}
            on={addedPictures}
            onChange={on => change({ addedPictures: on })}
          />
        )}
        {!(kind === 'film' && film === 'signal') && (
          <Toggle label="Name in the picture" on={captioned} onChange={on => change({ captioned: on })} />
        )}
      </section>
      {captioned && !(kind === 'film' && film === 'signal') && (
        <section>
          <TextField label="Title" value={title} maxLength={80} onChange={next => change({ title: next })} />
          <TextField label="Second line" value={detail} maxLength={100} onChange={next => change({ detail: next })} />
        </section>
      )}
      {photo && (
        <Part name="Size" fact={`${target.width} × ${target.height}`}>
          <Choice
            label="Size"
            value={String(times)}
            options={ENLARGEMENTS.map(value => ({
              value: String(value),
              label: value === 1 ? 'Network size' : `${value} ×`,
            }))}
            onChange={value => change({ times: Number(value) as typeof times })}
          />
          <span className="photo-types">
            <Button onClick={mode.savePng}>Save PNG</Button>
            <Button onClick={mode.saveJpeg}>Save JPEG</Button>
          </span>
        </Part>
      )}
    </aside>
  );
}
