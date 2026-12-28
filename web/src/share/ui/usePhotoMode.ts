import { useEffect, useMemo, useRef, useState } from 'react';
import { hasAddedPicture } from '../../model/moduleLook.ts';
import { createTransport } from '../film/timeline.ts';
import { photoCamera } from './photoCamera.ts';
import { useFilmPreview } from './useFilmPreview.ts';
import type { RackInView, Workbench } from '../../workbench/api.ts';
import type { CaptionText } from '../darkroom/caption.ts';
import type { Lens } from '../darkroom/lens.ts';
import { filmOf, FILM_SECONDS, type FilmId } from '../film/films.ts';
import { NothingToFilm } from '../film/recorder.ts';
import { aspectOf, FILM_FORMATS, formatOf } from '../studio/formats.ts';
import { moodOf } from '../studio/moods.ts';
import { createOperator, type Operator } from '../studio/operator.ts';
import type { ShotId } from '../studio/shotList.ts';
import { heroShot, setUp } from '../studio/shots.ts';
import type { Of } from '../studio/subjects.ts';
import {
  after,
  formatsOf,
  nearestOpening,
  nextFormat,
  nextLight,
  nextTag,
  OPENINGS,
  START,
  type Kind,
  type Settings,
} from './photoSettings.ts';
import { useArrangedSet } from './useArrangedSet.ts';
import { usePhotoStudio } from './usePhotoStudio.ts';
import { useShooting } from './useShooting.ts';
import type { ViewfinderHandle } from './Viewfinder.tsx';

/** Everything photo mode can do, for its controls and its keys alike. It never touches the project. */
export function usePhotoMode(workbench: Workbench, rack: RackInView | null) {
  const project = useMemo(() => workbench.shown?.project ?? rack?.project ?? null, []),
    { animations, notify, openSheet, selection } = workbench;
  const studio = usePhotoStudio(
      workbench,
      project,
      why => {
        openSheet(null);
        notify({ text: why, tone: 'problem' });
      },
      true,
    ),
    viewfinder = useRef<ViewfinderHandle>(null);
  const [settings, setSettings] = useState<Settings>(() => ({ ...START, title: workbench.patchName, detail: '' }));
  const [lens, setLens] = useState<Lens>({ focalMm: 50, stop: 2, focusMm: 1000 }),
    [bare, setBare] = useState(false),
    [more, setMore] = useState(false);
  const transport = useMemo(() => createTransport(), []);
  const { kind, of, format, mood, highlight, addedPictures, captioned, title, detail, film, seconds, soft } = settings;
  const size = formatOf(format).size,
    aspect = aspectOf(size),
    { paths: tags } = workbench.tags.project.patch;
  const among = useMemo(() => (highlight === 'all' ? null : new Set(tags[highlight]?.connectionIds)), [highlight]);
  const caption = useMemo<CaptionText | null>(
    () => (captioned && title.trim() ? { title, detail } : null),
    [captioned, title, detail],
  );
  /** The chosen module, else the chosen device of the desk. */
  const selectedId = selection.kind === 'modules' ? selection.primary : (studio?.set.scene.table()?.chosen ?? null);

  const operator = useMemo<Operator | null>(
    () => studio && createOperator(heroShot(studio.set.scene, project, aspect)),
    [studio],
  );
  const lensMoved = () => {
    if (operator) setLens(operator.view().lens);
  };
  useEffect(lensMoved, [operator]);
  const shooting = useShooting({ studio, operator, settings, caption, among, viewfinder, notify }),
    { work } = shooting;
  const change = (next: Partial<Settings>) => {
    if (!work) setSettings(now => ({ ...now, ...next }));
  };
  const set = useArrangedSet(studio, mood, addedPictures, among, viewfinder);

  const moved = () => {
    lensMoved();
    viewfinder.current?.refresh();
  };
  const shoot = (id: ShotId) => {
    const view = studio && operator && !work && setUp(id, studio.set.scene, project, aspect, selectedId, of);
    if (!view) {
      if (studio && !work) notify({ text: 'There is no cable to photograph.' });
      return;
    }
    operator!.go(view, animations);
    setLens(view.lens);
    viewfinder.current?.refresh();
  };
  const turnLens = (next: Partial<Lens>) => {
    if (work) return;
    operator?.setLens(next);
    moved();
  };
  const orbit = (dx: number, dy: number) => {
    if (work) return;
    operator?.orbit(dx, dy);
    viewfinder.current?.refresh();
  };
  const dolly = (amount: number) => {
    if (work) return;
    operator?.dolly(amount);
    moved();
  };
  const setOf = (next: Of) => {
    if (work || next === of) return;
    change({ of: next });
    const view = !filming && studio && setUp('hero', studio.set.scene, project, aspect, null, next);
    if (!view) return;
    operator!.go(view, animations);
    setLens(view.lens);
    viewfinder.current?.refresh();
  };
  const roll = (next: FilmId) => transport.load(filmOf(next).seconds, animations);
  const setKind = (next: Kind) => {
    if (work || next === kind) return;
    if (next === 'photo') {
      change({ kind: next });
      return;
    }
    roll(film);
    change({
      kind: next,
      format: FILM_FORMATS.includes(format) ? format : '9:16',
      mood: filmOf(film).mood,
      seconds: filmOf(film).seconds,
    });
  };
  const setFilm = (next: FilmId) => {
    if (work || next === film) return;
    roll(next);
    change({ film: next, mood: filmOf(next).mood, seconds: filmOf(next).seconds });
  };
  const setSeconds = (next: number) => {
    if (work) return;
    transport.setLength(next);
    change({ seconds: next });
  };
  const filming = kind === 'film';
  const preview = useFilmPreview(studio, {
    choice: filming && !work && set.current ? { film, size, seconds, among, soft, of } : null,
    look: moodOf(mood).look,
    caption,
    transport,
    viewfinder,
    nothingToFilm: () => notify({ text: new NothingToFilm().message, tone: 'problem' }),
  });
  const camera =
    studio && operator && photoCamera(studio, operator, moodOf(mood).look, caption, { view: moved, lens: moved });
  const picture = filming ? preview.picture : camera?.picture,
    hand = filming ? preview.hand : camera?.hand;

  const makeFilm = async () => {
    if (work || !studio || !operator) return;
    // The live film leaves the stage, and its time stands still until the saved one is done.
    preview.drop();
    transport.hold(true);
    await shooting.saveFilm(transport);
    transport.hold(false);
  };
  const close = () => {
    if (work?.stop) work.stop();
    else if (!work) openSheet(null);
  };

  return {
    /** Whether any module has a picture its user added, which may then be left out. */
    hasAddedPictures: !!project?.definitions.some(hasAddedPicture),
    studio,
    viewfinder,
    ready: set.ready,
    settings,
    size,
    aspect,
    formats: formatsOf(kind),
    tags,
    lens,
    bare,
    more,
    work,
    picture,
    hand,
    transport,
    secondsRange: FILM_SECONDS,
    change,
    hasRack: !!project,
    /** Whether there is a desk to show as a whole, beside the rack at hand. */
    hasDesk: !!project && !!studio?.set.scene.table(),
    setOf,
    shoot,
    turnLens,
    orbit,
    dolly,
    setKind,
    setFilm,
    setSeconds,
    close,
    setBare,
    setMore,
    makeFilm: () => void makeFilm(),
    savePng: () => void shooting.savePicture('image/png'),
    saveJpeg: () => void shooting.savePicture('image/jpeg'),
    stop: () => work?.stop?.(),
    nextLight: () => change(nextLight(settings)),
    nextFormat: () => change(nextFormat(settings)),
    nextTag: () => change(nextTag(settings, tags.length)),
    moreBlur: () =>
      filming ? change({ soft: !soft }) : turnLens({ stop: after(OPENINGS, nearestOpening(lens.stop)) }),
  };
}
export type PhotoMode = ReturnType<typeof usePhotoMode>;
