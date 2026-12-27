import { Suspense, useMemo, useRef } from 'react';
import { lazySheet } from '../release/views.tsx';
import type { Feature, Workbench } from '../workbench/api.ts';
import { PAGE, pageActions, PHOTO, photoActions } from './actions.ts';
import { pageDesk, photoMode, usePartsAtHand } from './parts.ts';
import type { PageDesk as PageDeskState } from './ui/usePageDesk.ts';
import type { PhotoMode as PhotoModeState } from './ui/usePhotoMode.ts';

const PhotoMode = lazySheet(photoMode),
  PageDesk = lazySheet(pageDesk);

/** Showing the rack to others: photos, short films, and a page with a link preview. None of it changes the project or leaves this computer. */
export function useShare(workbench: Workbench): Feature {
  const { sheet, openSheet, setView } = workbench,
    photo = useRef<PhotoModeState>(null),
    page = useRef<PageDeskState>(null);
  usePartsAtHand();
  const now = useRef(workbench);
  now.current = workbench;
  /** Pictures are taken of the studio as 3D shows it: rack, desk, room and light. So 3D is shown while they are made. */
  const openInStudio = (sheet: typeof PHOTO | typeof PAGE) => {
    setView('3D');
    openSheet(sheet);
  };
  const inside = useMemo(() => {
    const leave = () => now.current.openSheet(null);
    return [...photoActions(photo, leave), ...pageActions(page, leave)];
  }, []);
  return {
    actions: [
      {
        id: 'share.photo',
        title: 'Photo mode',
        inMenu: 'Photo and film',
        words: 'picture camera film video screenshot instagram export',
        group: 'Share',
        keys: ['h'],
        run: () => openInStudio(PHOTO),
      },
      {
        id: 'share.page',
        title: 'Share a link or a page',
        words: 'link website publish export preview send copy url',
        group: 'Share',
        keys: ['u'],
        run: () => openInStudio(PAGE),
      },
      ...inside.filter(({ during }) => during === sheet),
    ],
    exclusive: sheet === PHOTO || sheet === PAGE,
    needs3D: sheet === PHOTO ? 'photo mode' : undefined,
    layer:
      sheet === PHOTO ? (
        <Suspense>
          <PhotoMode workbench={workbench} live={photo} />
        </Suspense>
      ) : sheet === PAGE ? (
        <Suspense>
          <PageDesk workbench={workbench} live={page} />
        </Suspense>
      ) : null,
  };
}
