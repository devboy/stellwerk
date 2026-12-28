import { useState } from 'react';
import { Button, Outside } from '../design';
import { FEEDBACK } from '../addresses';
import { missingList, type Missing } from './missingList';
import './missing.css';

/** Takes the list of what is missing along, to ask for it on the feedback page. */
export function CopyMissing({ modules }: { modules: readonly Missing[] }) {
  const [copied, setCopied] = useState(false);
  const copy = () => void navigator.clipboard.writeText(missingList(modules)).then(() => setCopied(true));
  return (
    <div className="copy-missing">
      <Button onClick={copy}>{copied ? 'Copied' : 'Copy the list'}</Button>
      <span className="k-small">
        To ask for what is on it, paste it under <Outside href={FEEDBACK}>Leave feedback</Outside>.
      </span>
    </div>
  );
}
