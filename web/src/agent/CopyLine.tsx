import { useState } from 'react';
import { Button } from '../design';

/** Text to take elsewhere, and a button that copies it. */
export function CopyLine({
  text,
  what,
  command,
  main,
  whole,
}: {
  text: string;
  /** A part of the text that is never broken across lines, such as a code with its dashes. */
  whole?: string;
  what: string;
  /** Stays on one line and scrolls sideways, so that no word of it is broken. */
  command?: boolean;
  main?: boolean;
}) {
  const [copied, setCopied] = useState(false),
    [problem, setProblem] = useState(false);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      setProblem(false);
    } catch {
      setProblem(true);
    }
  };
  const [before, after] = whole ? text.split(whole) : [text];
  return (
    <div className="agent-copy">
      <p data-command={command || undefined} tabIndex={command ? 0 : undefined}>
        {before}
        {whole && <span className="agent-whole">{whole}</span>}
        {after}
      </p>
      <Button look={main ? 'main' : 'plain'} aria-label={`Copy ${what}`} onClick={() => void copy()}>
        {copied ? 'Copied' : 'Copy'}
      </Button>
      {problem && (
        <p className="agent-copy__problem" role="alert">
          The browser did not let the app copy. Select the text and copy it.
        </p>
      )}
    </div>
  );
}
