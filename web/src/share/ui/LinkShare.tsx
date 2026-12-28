import { messageOf } from '../../loading/parts.ts';
import { useEffect, useState } from 'react';
import { backend } from '../../backend';
import { Button, Choice, Toggle } from '../../design';
import type { Link } from '../../generated/contracts';
import type { Workbench } from '../../workbench/api.ts';
import { linkTo, LONGEST_SENSIBLE } from '../link/address.ts';
import { pageOfLinks, publicHost } from '../link/page.ts';
import { download } from './save.ts';

/** The rack as a link that carries it. */
export function LinkShare({ workbench }: { workbench: Workbench }) {
  const [notes, setNotes] = useState(false),
    [whole, setWhole] = useState(true),
    [link, setLink] = useState<Link | null>(null),
    [problem, setProblem] = useState(''),
    [copied, setCopied] = useState(false);
  const inView = workbench.rack,
    rack = inView?.document?.rack,
    // Without a rack the desk is all there is to hand out.
    desk = whole || !inView ? (workbench.deskId ?? undefined) : undefined;
  useEffect(() => {
    let current = true;
    setLink(null);
    setCopied(false);
    setProblem('');
    if (!inView && !desk) return;
    backend()
      .makeLink({ rack, desk, notes })
      .then(
        made => {
          if (current) setLink(made);
        },
        (cause: unknown) => {
          if (current) setProblem(messageOf(cause));
        },
      );
    return () => {
      current = false;
    };
  }, [rack, desk, notes, inView?.project ?? workbench.desk]);

  const address = link && linkTo(pageOfLinks(), link),
    long = !!address && address.length > LONGEST_SENSIBLE;
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(address!);
      setCopied(true);
    } catch {
      setProblem('The browser did not let the app copy. Select the address and copy it.');
    }
  };
  const saveFile = async () => {
    try {
      const { name, content } = desk ? await backend().saveDeskFile({ desk }) : await backend().exportRack({ rack });
      download({ name, content });
    } catch (cause) {
      setProblem(messageOf(cause));
    }
  };

  return (
    <section className="link-share" aria-labelledby="link-share-title">
      <h3 id="link-share-title" className="k-heading">
        A link to this {desk ? 'desk' : 'rack'}
      </h3>
      {workbench.deskId && inView && (
        <Choice
          label="What the link holds"
          value={whole ? 'desk' : 'rack'}
          options={[
            { value: 'desk', label: 'The desk' },
            { value: 'rack', label: 'This rack' },
          ]}
          onChange={value => setWhole(value === 'desk')}
        />
      )}
      <p className="k-small">
        Whoever opens it sees the {desk ? 'desk' : 'rack'} and can keep it. It travels in the address itself; nothing is
        uploaded.
        {backend().computer && ` It opens at ${publicHost()}.`}
      </p>
      <div className="link-share__row">
        <input
          className="link-share__address"
          readOnly
          value={address ?? ''}
          placeholder={problem ? '' : 'Making the link'}
          aria-label="The link"
          onFocus={event => event.target.select()}
        />
        <Button look={long ? 'plain' : 'main'} disabled={!address} onClick={() => void copy()}>
          {copied ? 'Copied' : 'Copy link'}
        </Button>
      </div>
      {problem && (
        <p className="link-share__warning" role="alert">
          {problem}
        </p>
      )}
      {long && (
        <p className="link-share__warning" role="status">
          At {address.length.toLocaleString('en')} characters this link is too long for many apps. Send the file
          instead: <Button onClick={() => void saveFile()}>{desk ? 'Save the desk' : 'Save the rack'} as a file</Button>
        </p>
      )}
      {link && link.standIns.length > 0 && (
        <details className="link-share__standins">
          <summary>
            {link.standIns.length === 1
              ? '1 module of yours is not in the public library and travels as a blank stand-in'
              : `${link.standIns.length} modules of yours are not in the public library and travel as blank stand-ins`}
          </summary>
          <p className="k-small">{link.standIns.join(', ')}. Width, cables and settings go along; the faces do not.</p>
        </details>
      )}
      <Toggle
        label="With my notes"
        detail={inView ? 'On modules, cables and tags' : 'On cables and tags'}
        on={notes}
        onChange={setNotes}
      />
    </section>
  );
}
