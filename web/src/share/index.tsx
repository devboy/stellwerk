import { Suspense, useMemo, useRef } from 'react';
import { lazySheet } from '../release/views.tsx';
import type { Action, Feature, Workbench } from '../workbench/api.ts';
import { PAGE, pageActions, PHOTO, photoActions } from './actions.ts';
import { pageDesk, photoMode, usePartsAtHand } from './parts.ts';
import type { PageDesk as PageDeskState } from './ui/usePageDesk.ts';
import type { PhotoMode as PhotoModeState } from './ui/usePhotoMode.ts';

const PhotoMode = lazySheet(photoMode),
  PageDesk = lazySheet(pageDesk);

/** Showing the rack to others: photos, short films, and a page with a link preview. None of it changes the project or leaves this computer. */
export function useShare(workbench: Workbench): Feature {
  const { rack, sheet, openSheet } = workbench,
    // A desk without a rack is photographed too, once something stands on it.
    photographable = !!rack || !workbench.bare,
    photographs = sheet === PHOTO && photographable,
    photo = useRef<PhotoModeState>(null),
    page = useRef<PageDeskState>(null);
  usePartsAtHand();
  const now = useRef(workbench);
  now.current = workbench;
  const inside = useMemo(() => {
    const leave = () => now.current.openSheet(null);
    return [...photoActions(photo, leave), ...pageActions(page, leave)];
  }, []);
  return {
    actions: [
      ...(photographable
        ? ([
            {
              id: 'share.photo',
              title: 'Photo mode',
              inMenu: 'Photo and film',
              words: 'picture camera film video screenshot instagram export',
              group: 'Share',
              keys: ['h'],
              run: () => openSheet(PHOTO),
            },
          ] satisfies Action[])
        : []),
      // Without a rack the sheet holds the link to the desk alone.
      ...(rack || workbench.deskId
        ? ([
            {
              id: 'share.page',
              title: 'Share a link or a page',
              words: 'link website publish export preview send copy url',
              group: 'Share',
              keys: ['u'],
              run: () => openSheet(PAGE),
            },
          ] satisfies Action[])
        : []),
      ...inside.filter(({ during }) => during === sheet),
    ],
    exclusive: photographs || sheet === PAGE,
    needs3D: photographs ? 'photo mode' : undefined,
    layer:
      photographs ? (
        <Suspense>
          <PhotoMode workbench={workbench} rack={rack} live={photo} />
        </Suspense>
      ) : sheet === PAGE ? (
        <Suspense>
          <PageDesk workbench={workbench} live={page} />
        </Suspense>
      ) : null,
  };
}
