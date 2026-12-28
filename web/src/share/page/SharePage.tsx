import { rimStyle } from '../../model/cableColor.ts';
import type { ReactNode } from 'react';
import type { PublicCable, PublicJack, PublicPatch } from './publicPatch.ts';
import { RackDrawing } from './RackDrawing.tsx';
import { counted } from '../../model/counted.ts';

export type PageMedia = { film: boolean; /** How many pictures there are for looking around. */ turn: number };
export type PageProps = {
  patch: PublicPatch;
  media: PageMedia;
  /** Where the page will be, ending in a slash; null while that is not known. */ address: string | null;
};

const PREVIEW = { file: 'preview.jpg', width: 1200, height: 630 } as const;
const factsOf = ({ moduleCount, cables }: PublicPatch) =>
  `${counted(moduleCount, 'module')}, ${counted(cables.length, 'cable')}`;
/** Used where no description was written. */
export const descriptionOf = (patch: PublicPatch) =>
  patch.text || `A modular synthesizer patch with ${factsOf(patch).replace(', ', ' and ')}.`;

function Head({ patch, address }: PageProps) {
  const text = descriptionOf(patch),
    picture = address && `${address}${PREVIEW.file}`;
  return (
    <head>
      <meta charSet="utf-8" />
      {/* Styles are allowed inline because every cable carries its colour as one. */}
      <meta
        httpEquiv="Content-Security-Policy"
        content="default-src 'self'; style-src 'self' 'unsafe-inline'; connect-src 'none'; base-uri 'none'; form-action 'none'"
      />
      <meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover" />
      <title>{patch.title}</title>
      <meta name="description" content={text} />
      <meta name="theme-color" content="#060607" />
      <meta property="og:type" content="website" />
      <meta property="og:title" content={patch.title} />
      <meta property="og:description" content={text} />
      {address && (
        <>
          <link rel="canonical" href={address} />
          <meta property="og:url" content={address} />
        </>
      )}
      {picture && (
        <>
          <meta property="og:image" content={picture} />
          <meta property="og:image:type" content="image/jpeg" />
          <meta property="og:image:width" content={String(PREVIEW.width)} />
          <meta property="og:image:height" content={String(PREVIEW.height)} />
          <meta property="og:image:alt" content={`${patch.title}: the rack with its cables`} />
          <meta name="twitter:image" content={picture} />
        </>
      )}
      <meta name="twitter:card" content="summary_large_image" />
      <meta name="twitter:title" content={patch.title} />
      <meta name="twitter:description" content={text} />
      <link rel="icon" href="icon.svg" type="image/svg+xml" />
      <link rel="preload" href="font.woff2" as="font" type="font/woff2" crossOrigin="anonymous" />
      <link rel="stylesheet" href="page.css" />
    </head>
  );
}

const End = ({ module, jack }: PublicJack): ReactNode => (
  <span>
    <b>{module}</b> {jack}
  </span>
);

function Cable({ cable, index }: { cable: PublicCable; index: number }) {
  return (
    <li>
      <button
        type="button"
        data-shows={index}
        aria-pressed="false"
        style={{ color: cable.color, ...rimStyle(cable.color) }}
      >
        <i aria-hidden="true" />
        <End {...cable.from} />
        <End {...cable.to} />
        {cable.note && <small>{cable.note}</small>}
      </button>
    </li>
  );
}

/** Cables by tag. One that belongs to several is listed in each, and those in none come last. */
function CableList({ patch: { groups, cables } }: Pick<PageProps, 'patch'>) {
  const grouped = new Set(groups.flatMap(group => group.cables)),
    rest = cables.map((_, index) => index).filter(index => !grouped.has(index));
  const all = [
    ...groups,
    ...(rest.length ? [{ name: groups.length ? 'Other cables' : 'Cables', color: '', cables: rest, note: null }] : []),
  ];
  return (
    <div className="list">
      {all.map(({ name, color, cables: own, note }) => (
        <section key={name}>
          <h3>
            {color ? (
              <button
                type="button"
                data-shows={own.join(' ')}
                aria-pressed="false"
                style={{ color, ...rimStyle(color) }}
              >
                <i aria-hidden="true" />
                <span>{name}</span>
              </button>
            ) : (
              name
            )}
          </h3>
          {note && <p>{note}</p>}
          <ol>
            {own.map(index => (
              <Cable key={index} index={index} cable={cables[index]!} />
            ))}
          </ol>
        </section>
      ))}
    </div>
  );
}

/** The whole page. It works without its script, which only adds highlighting, zooming and looking around. */
export function SharePage(props: PageProps) {
  const { patch, media } = props;
  return (
    <html lang="en">
      <Head {...props} />
      <body>
        <header>
          {media.film ? (
            <video poster="cover.jpg" autoPlay muted loop playsInline aria-label="A film of the rack">
              <source src="film-tall.mp4" type="video/mp4" media="(max-aspect-ratio: 1/1)" />
              <source src="film.mp4" type="video/mp4" />
            </video>
          ) : (
            <picture>
              <source srcSet="cover-tall.jpg" media="(max-aspect-ratio: 1/1)" />
              <img src="cover.jpg" alt="The rack with its cables" decoding="sync" />
            </picture>
          )}
          <div className="words">
            <h1>{patch.title}</h1>
            <p>{patch.text || factsOf(patch)}</p>
          </div>
        </header>
        <main>
          <section className="patch" aria-label="The patch">
            <div className="stage" id="stage">
              <RackDrawing rack={patch.rack} cables={patch.cables} />
              <div className="zoom">
                <button type="button" data-zoom="in" aria-label="Closer">
                  +
                </button>
                <button type="button" data-zoom="out" aria-label="Further">
                  −
                </button>
                <button type="button" data-zoom="all">
                  Whole rack
                </button>
              </div>
            </div>
            <CableList patch={patch} />
          </section>
          {media.turn > 0 && (
            <section className="turn" id="turn" data-count={media.turn}>
              <img src="turn/1.jpg" alt="The rack from the side" loading="lazy" draggable={false} />
              <button type="button">Look around</button>
              <p hidden>Drag to look around</p>
            </section>
          )}
          {patch.desk && (
            <section className="modules">
              <h2>On the desk</h2>
              <ul>
                {patch.desk.gear.map(({ maker, model, count }) => (
                  <li key={`${maker} ${model}`}>
                    <b>{count > 1 ? `${count} × ${model}` : model}</b> {maker}
                  </li>
                ))}
              </ul>
              <ul>
                {patch.desk.cables.map(({ from, to, joint, color, tags }, index) => (
                  <li key={index} style={{ color }}>
                    {from} {joint} {to}
                    {tags.length > 0 && <small> {tags.join(', ')}</small>}
                  </li>
                ))}
              </ul>
            </section>
          )}
          <section className="modules">
            <h2>Modules in this patch</h2>
            <ul>
              {patch.modules.map(({ maker, model }) => (
                <li key={`${maker} ${model}`}>
                  <b>{model}</b> {maker}
                </li>
              ))}
            </ul>
          </section>
        </main>
        <footer>The cables show how the patch is wired. Made with Stellwerk.</footer>
        <script src="page.js" defer />
      </body>
    </html>
  );
}
