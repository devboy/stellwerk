import type { Action } from '../workbench/api.ts';
import { SHOT_LIST } from './studio/shotList.ts';
import { LEAP_S, STEP_S } from './film/timeline.ts';
import type { Live } from './ui/live.ts';
import type { PageDesk } from './ui/usePageDesk.ts';
import type { PhotoMode } from './ui/usePhotoMode.ts';

/** The ids of the two sheets sharing opens. */
export const PHOTO = 'photo',
  PAGE = 'share';

/** The keys of photo mode. They reach whatever is open, so the list itself never changes. */
export function photoActions(live: Live<PhotoMode>, leave: () => void): Action[] {
  const action = (
    id: string,
    title: string,
    keys: readonly string[],
    run: (mode: PhotoMode) => void,
    when?: (mode: PhotoMode) => boolean,
  ): Action => ({
    id: `share.photo.${id}`,
    title,
    group: 'Share',
    keys,
    during: PHOTO,
    when: () => !!live.current && (!when || when(live.current)),
    run() {
      if (live.current) run(live.current);
    },
  });
  const held = (id: string, title: string, key: string, run: (mode: PhotoMode) => void) => ({
    ...action(id, title, [key], run),
    repeats: true,
  });
  const isPhoto = ({ settings }: PhotoMode) => settings.kind === 'photo',
    isFilm = (mode: PhotoMode) => !isPhoto(mode) && !mode.work;
  const camera = (id: string, title: string, key: string, run: (mode: PhotoMode) => void) => ({
    ...held(id, title, key, run),
    when: () => !!live.current && isPhoto(live.current),
  });
  const time = (id: string, title: string, key: string, seconds: number) => ({
    ...action(id, title, [key], mode => mode.transport.step(seconds), isFilm),
    repeats: true,
  });
  return [
    {
      id: 'share.photo.close',
      title: 'Leave photo mode, or stop the film',
      group: 'Share',
      keys: ['escape'],
      during: PHOTO,
      run: () => (live.current ? live.current.close() : leave()),
    },
    ...SHOT_LIST.map(({ id, name }, index) =>
      action(`shot.${id}`, `Shot: ${name}`, [String(index + 1)], mode => mode.shoot(id), isPhoto),
    ),
    action('light', 'Next light', ['l'], mode => mode.nextLight()),
    action('format', 'Next format', ['f'], mode => mode.nextFormat()),
    action('tag', 'Next tag', ['g'], mode => mode.nextTag()),
    action('blur', 'More blur, or a soft background', ['b'], mode => mode.moreBlur()),
    action('kind', 'Photo or film', ['v'], mode => mode.setKind(isPhoto(mode) ? 'film' : 'photo')),
    action('more', 'More settings', ['m'], mode => mode.setMore(!mode.more)),
    action('bare', 'Only the picture', ['h'], mode => mode.setBare(!mode.bare)),
    action('save', 'Save the picture, or make the film', ['enter'], mode =>
      isPhoto(mode) ? mode.savePng() : mode.makeFilm(),
    ),
    camera('left', 'Camera left', 'arrowleft', mode => mode.orbit(14, 0)),
    camera('right', 'Camera right', 'arrowright', mode => mode.orbit(-14, 0)),
    camera('up', 'Camera up', 'arrowup', mode => mode.orbit(0, 14)),
    camera('down', 'Camera down', 'arrowdown', mode => mode.orbit(0, -14)),
    camera('closer', 'Closer', '+', mode => mode.dolly(-0.08)),
    camera('further', 'Further', '-', mode => mode.dolly(0.08)),
    action('play', 'Play or pause the film', ['space'], mode => mode.transport.toggle(), isFilm),
    time('back', 'Film back a little', 'arrowleft', -STEP_S),
    time('on', 'Film on a little', 'arrowright', STEP_S),
    time('leap-back', 'Film back a second', 'shift+arrowleft', -LEAP_S),
    time('leap-on', 'Film on a second', 'shift+arrowright', LEAP_S),
  ];
}

export function pageActions(live: Live<PageDesk>, leave: () => void): Action[] {
  return [
    { id: 'share.page.close', title: 'Leave sharing', group: 'Share', keys: ['escape'], during: PAGE, run: leave },
    {
      id: 'share.page.write',
      title: 'Make the share page',
      group: 'Share',
      keys: ['mod+enter'],
      during: PAGE,
      when: () => live.current?.canWrite ?? false,
      run: () => live.current?.write(),
    },
  ];
}
