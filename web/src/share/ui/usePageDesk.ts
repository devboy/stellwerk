import { messageOf } from '../../loading/parts.ts';
import { useEffect, useMemo, useRef, useState } from 'react';
import type { RackInView, Workbench } from '../../workbench/api.ts';
import { readAddress } from '../page/address.ts';
import { publicDesk } from '../page/publicDesk.ts';
import { publicPatch } from '../page/publicPatch.ts';
import { descriptionOf } from '../page/SharePage.tsx';
import { createPageCamera } from '../page/shootPage.ts';
import { revealPage, writePage, type MadePage } from '../page/writePage.ts';
import { download } from './save.ts';
import { pictureStatus } from '../studio/pictureWait.ts';
import { usePhotoStudio } from './usePhotoStudio.ts';

export type PageSettings = {
  title: string;
  text: string;
  address: string;
  addedPictures: boolean;
  notes: boolean;
  film: boolean;
  turn: boolean;
};
export type PageWork = { label: string; part: number | null } | null;

/** Makes a share page: what goes in, how its link will look, and the finished folder. */
export function usePageDesk(workbench: Workbench, rack: RackInView) {
  const project = useMemo(() => workbench.shown?.project ?? rack.project, []),
    { openSheet, notify } = workbench;
  /** The picture was given up: the link can still be copied, a page can't be made. */
  const [refused, setRefused] = useState(false);
  const studio = usePhotoStudio(workbench, project, () => setRefused(true)),
    leaving = useRef(new AbortController()),
    stop = useRef<AbortController | null>(null);
  // Outside photos belong to their makers, so the page starts with the app's own drawings.
  const [settings, setSettings] = useState<PageSettings>(() => ({
    title: workbench.patchName,
    text: '',
    address: '',
    addedPictures: false,
    notes: false,
    film: false,
    turn: true,
  }));
  const [preview, setPreview] = useState<{ blob: Blob; url: string } | null>(null),
    [fresh, setFresh] = useState(false),
    [work, setWork] = useState<PageWork>(null),
    [written, setWritten] = useState<MadePage | null>(null);
  const address = readAddress(settings.address);
  /** What the page says beside the rack at hand, once the desk can be looked at. */
  const desk = useMemo(() => publicDesk(studio?.set.scene.table() ?? null), [studio]);
  const patch = useMemo(() => publicPatch(project, { ...settings, desk }).patch, [settings, desk]),
    text = descriptionOf(patch);

  useEffect(() => {
    if (!studio) return;
    const outdated = new AbortController();
    setFresh(false);
    setRefused(false);
    studio
      .work(signal => createPageCamera(studio, settings.addedPictures, signal).preview(), outdated.signal)
      .then(blob => {
        setPreview({ blob, url: URL.createObjectURL(blob) });
        setFresh(true);
      })
      .catch(error => {
        if (outdated.signal.aborted || leaving.current.signal.aborted) return;
        console.error(error);
        setRefused(true);
      });
    return () => outdated.abort();
  }, [studio, settings.addedPictures]);
  useEffect(() => () => leaving.current.abort(), []);
  useEffect(
    () => () => {
      if (preview) URL.revokeObjectURL(preview.url);
    },
    [preview],
  );

  const canWrite = !!studio && !!preview && fresh && !work && !!settings.title.trim() && !address.problem;
  const change = (next: Partial<PageSettings>) => {
    if (work) return;
    setSettings(now => ({ ...now, ...next }));
    setWritten(null);
  };
  const write = async () => {
    if (!canWrite) return;
    const stopping = (stop.current = new AbortController()),
      gone = AbortSignal.any([stopping.signal, leaving.current.signal]);
    setWork({ label: 'Drawing the rack', part: null });
    try {
      const made = await studio.work(
        signal =>
          writePage(
            { ...settings, address: address.url, desk },
            project,
            createPageCamera(studio, settings.addedPictures, signal),
            preview.blob,
            (label, part) => {
              if (!gone.aborted) setWork({ label, part });
            },
            signal,
          ),
        stopping.signal,
      );
      if (made.kind === 'download') download(made);
      setWritten(made);
    } catch (error) {
      if (!gone.aborted) {
        console.error(error);
        notify({ text: error instanceof Error ? messageOf(error) : 'The page could not be made.', tone: 'problem' });
      }
    } finally {
      stop.current = null;
      if (!leaving.current.signal.aborted) setWork(null);
    }
  };
  return {
    settings,
    change,
    address,
    patch,
    text,
    preview,
    fresh,
    pictureStatus: pictureStatus(fresh, refused),
    work,
    written,
    canWrite,
    write: () => void write(),
    stop: () => stop.current?.abort(),
    /** Ends whatever is being made, too. */ close: () => openSheet(null),
    reveal: () => {
      if (written?.kind === 'folder') void revealPage(written.folder);
    },
  };
}
export type PageDesk = ReturnType<typeof usePageDesk>;
