import icon from '../../design/favicon.svg?raw';
import fontURL from '../../design/fonts/StellwerkSans.woff2?url';
import fontLicense from '../../design/fonts/OFL.txt?raw';
import { backend } from '../../backend/index.ts';
import type { Definition, PageRequest, Project } from '../../generated/contracts.ts';
import { panelAssetURL } from '../../client/assets.ts';
import script from './files/page.js?raw';
import style from './files/page.css?raw';
import { privateParts } from './privateParts.ts';
import { publicPatch, type PublicChoice } from './publicPatch.ts';
import { loadPart } from '../../release/parts.ts';
import { pageRenderer } from './renderer.ts';
import { SharePage } from './SharePage.tsx';
import type { PageCamera, PageFile, PageProgress } from './shootPage.ts';

export type PageOrder = PublicChoice & { address: string | null; film: boolean; turn: boolean };
/** A finished page: a folder on this computer, or, where there are none, one file to download. */
export type MadePage =
  { kind: 'folder'; folder: string; path: string; view: string } | { kind: 'download'; name: string; content: Blob };

const FACEPLATE_HEIGHT = 900,
  FACEPLATE_QUALITY = 0.84;
const text = (content: string, type: string) => new Blob([content], { type: `${type};charset=utf-8` });

/** A faceplate as a new, smaller picture: nothing of the original file but what can be seen gets out. */
async function faceplate(definition: Definition): Promise<Blob> {
  const image = new Image();
  image.src = panelAssetURL(definition)!;
  await image.decode();
  const canvas = document.createElement('canvas'),
    scale = Math.min(1, FACEPLATE_HEIGHT / image.naturalHeight);
  canvas.width = Math.round(image.naturalWidth * scale);
  canvas.height = Math.round(image.naturalHeight * scale);
  canvas.getContext('2d')!.drawImage(image, 0, 0, canvas.width, canvas.height);
  const blob = await new Promise<Blob | null>(resolve => {
    canvas.toBlob(resolve, 'image/jpeg', FACEPLATE_QUALITY);
  });
  canvas.width = canvas.height = 0;
  if (!blob) throw new Error(`The faceplate of ${definition.model} could not be read.`);
  return blob;
}

async function pageText(order: PageOrder, project: Project, turn: number) {
  const { patch, faceplates } = publicPatch(project, order);
  const renderer = await loadPart(pageRenderer);
  if (!renderer) throw new Error('Reload Stellwerk to make this page.');
  const { renderToStaticMarkup } = renderer;
  return {
    html: `<!doctype html>\n${renderToStaticMarkup(SharePage({ patch, media: { film: order.film, turn }, address: order.address }))}\n`,
    faceplates,
  };
}

/** Collects every file of the page and has it made into a folder or a download. Nothing is sent anywhere else. */
export async function writePage(
  order: PageOrder,
  project: Project,
  camera: PageCamera,
  preview: Blob,
  onProgress: PageProgress,
  signal: AbortSignal,
): Promise<MadePage> {
  onProgress('Drawing the rack', null);
  const { html, faceplates } = await pageText(order, project, order.turn ? camera.turnCount : 0),
    files: PageRequest['files'] = [];
  const wanted = {
    title: order.title,
    text: order.text,
    address: order.address ?? '',
    notes: order.notes,
    private: privateParts(project, order.notes),
  };
  const add = (file: PageFile) => {
    signal.throwIfAborted();
    files.push(file);
  };
  add({ name: 'index.html', content: text(html, 'text/html') });
  add({ name: 'page.css', content: text(style, 'text/css') });
  add({ name: 'page.js', content: text(script, 'text/javascript') });
  add({ name: 'icon.svg', content: text(icon, 'image/svg+xml') });
  add({ name: 'font.woff2', content: await (await fetch(fontURL)).blob() });
  add({ name: 'font-license.txt', content: text(fontLicense, 'text/plain') });
  add({ name: 'preview.jpg', content: preview });
  for (const [index, definition] of faceplates.entries())
    add({ name: `panels/${index + 1}.jpg`, content: await faceplate(definition) });
  onProgress('Taking the pictures', null);
  for await (const file of camera.covers()) add(file);
  if (order.turn)
    for await (const file of camera.turn(part => onProgress('Taking the pictures for looking around', part))) add(file);
  if (order.film) for await (const file of camera.film(part => onProgress('Making the film', part))) add(file);
  const request = { order: wanted, files },
    { computer } = backend();
  onProgress(computer ? 'Writing the folder' : 'Packing the page', null);
  if (computer) return { kind: 'folder', ...(await computer.writePage(request, signal)) };
  const { name, content } = await backend().packPage(request, signal);
  return { kind: 'download', name, content };
}

/** Showing the folder is a convenience; the page is written either way. */
export const revealPage = (folder: string) =>
  backend()
    .computer?.revealPage({ folder })
    .catch(() => undefined);
