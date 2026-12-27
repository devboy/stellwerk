import { useState } from 'react';
import { Button } from '../design';
import { missingList, type Missing } from './missingList';
import './missing.css';

/** Takes the list of what is missing along, to tell whoever can add it. */
export function CopyMissing({ modules }: { modules: readonly Missing[] }) {
  const [copied, setCopied] = useState(false);
  const copy = () => void navigator.clipboard.writeText(missingList(modules)).then(() => setCopied(true));
  return (
    <div className="copy-missing">
      <Button onClick={copy}>{copied ? 'Copied' : 'Copy the list'}</Button>
      <span className="k-small">Send it to whoever gave you the link.</span>
    </div>
  );
}
