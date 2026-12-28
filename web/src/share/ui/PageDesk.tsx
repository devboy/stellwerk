import { backend } from '../../backend';
import { hasAddedPicture } from '../../model/moduleLook.ts';
import { Button, IconButton, TextArea, TextField, Toggle } from '../../design';
import { EXPORTED_FIELDS, NEVER_EXPORTED } from '../page/publicPatch.ts';
import { LinkCard } from './LinkCard.tsx';
import { LinkShare } from './LinkShare.tsx';
import { download } from './save.ts';
import { usePageDesk, type PageDesk as Desk } from './usePageDesk.ts';
import { useLive, type Live } from './live.ts';
import type { RackInView, Workbench } from '../../workbench/api.ts';
import './share.css';

function Result({ desk: { written, reveal } }: { desk: Desk }) {
  if (!written) return null;
  if (written.kind === 'download')
    return (
      <section className="page-result" role="status">
        <h3 className="k-heading">The page is ready</h3>
        <p className="k-small">{written.name} is in your downloads. Unpack it and put its folder on a web server.</p>
        <div className="page-buttons">
          <Button onClick={() => download(written)}>Download it again</Button>
        </div>
      </section>
    );
  return (
    <section className="page-result" role="status">
      <h3 className="k-heading">The page is ready</h3>
      <p className="k-small">It is only on this computer until you put the folder on a web server.</p>
      <p className="k-small page-path">{written.path}</p>
      <div className="page-buttons">
        <Button look="main" onClick={() => window.open(written.view, '_blank', 'noopener')}>
          Look at it
        </Button>
        <Button onClick={reveal}>Show the folder</Button>
      </div>
    </section>
  );
}

type Props = { workbench: Workbench; live: Live<Desk> };

/** Everything about a share page on one screen: the words, what goes out, and the link as others will see it. */
export default function PageDesk({ workbench, live }: Props) {
  const { rack } = workbench;
  return (
    <div className="page-desk k-ui" role="dialog" aria-labelledby="page-desk-title">
      <header>
        <div>
          <h2 id="page-desk-title" className="k-title">
            Share
          </h2>
          <p className="k-small">
            {rack
              ? 'Send a link, or make a page others can look at. Neither publishes anything by itself.'
              : 'Send a link. It publishes nothing by itself.'}
          </p>
        </div>
        <IconButton icon="close" label="Close" keys={['Esc']} side="left" onClick={() => workbench.openSheet(null)} />
      </header>
      <LinkShare workbench={workbench} />
      {rack && <OwnPage workbench={workbench} rack={rack} live={live} />}
    </div>
  );
}

/** The page about the rack in view, with a picture of it. */
function OwnPage({ workbench, rack, live }: Props & { rack: RackInView }) {
  const desk = usePageDesk(workbench, rack);
  useLive(live, desk);
  const { settings, change, address, patch, text, preview, work, canWrite, write, stop } = desk;
  const folders = !!backend().computer;
  return (
    <>
      <h3 className="k-heading page-desk__part">A page of its own</h3>
      <fieldset disabled={work !== null}>
        <TextField
          label="Title"
          value={settings.title}
          maxLength={90}
          problem={settings.title.trim() ? undefined : 'The page needs a title'}
          onChange={title => change({ title })}
        />
        <TextArea
          label="Description"
          value={settings.text}
          maxLength={300}
          placeholder={text}
          onChange={next => change({ text: next })}
        />
        <TextField
          label="Address"
          value={settings.address}
          placeholder="https://"
          inputMode="url"
          autoComplete="off"
          spellCheck={false}
          problem={address.problem}
          hint={address.url ? undefined : 'Where the page will be. Without it, links to the page show no picture.'}
          onChange={next => change({ address: next })}
        />
        <Toggle
          label="Film at the top"
          detail="Instead of a photo. Takes a few minutes"
          on={settings.film}
          onChange={film => change({ film })}
        />
        <Toggle
          label="Look around in 3D"
          detail="Adds about 6 MB, loaded only when somebody asks for it"
          on={settings.turn}
          onChange={turn => change({ turn })}
        />
        {rack.project.definitions.some(hasAddedPicture) && (
          <Toggle
            label="Your pictures"
            detail="Pictures you added to modules may belong to others. Without them the page shows the drawn faces"
            on={settings.addedPictures}
            onChange={addedPictures => change({ addedPictures })}
          />
        )}
        <Toggle
          label="My notes"
          detail="On cables and tags"
          on={settings.notes}
          onChange={notes => change({ notes })}
        />
      </fieldset>
      <div className="page-side">
        <Result desk={desk} />
        <section>
          <h3 className="k-heading">The link, as others see it</h3>
          <LinkCard
            picture={preview?.url ?? null}
            status={desk.pictureStatus}
            title={settings.title}
            text={text}
            address={address.url}
          />
        </section>
        <section>
          <h3 className="k-heading">What goes out</h3>
          <ul className="page-fields">
            {EXPORTED_FIELDS.filter(({ when }) =>
              when === 'desk' ? !!patch.desk : when === 'always' || settings[when],
            ).map(({ what, words }) => (
              <li key={what}>
                {what}
                {words && <small>{words(patch).join(', ')}</small>}
              </li>
            ))}
          </ul>
          <p className="k-small">{NEVER_EXPORTED}</p>
        </section>
        {work ? (
          <section className="photo-work" role="status">
            <p className="k-heading">{work.label}</p>
            <progress max={1} value={work.part ?? undefined} aria-label={work.label} />
            <Button onClick={stop}>Stop</Button>
          </section>
        ) : (
          <div className="page-buttons">
            <Button look={desk.written ? 'plain' : 'main'} keys={['⌘', '↵']} disabled={!canWrite} onClick={write}>
              {desk.written ? 'Make it again' : folders ? 'Make the page' : 'Download the page'}
            </Button>
          </div>
        )}
      </div>
    </>
  );
}
