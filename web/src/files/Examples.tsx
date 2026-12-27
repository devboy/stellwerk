import { useState } from 'react';
import { Button, ListRow } from '../design';
import { RowWithTools } from '../planning/ui/parts';
import type { ExampleItem } from './exampleList';

type Props = {
  items: readonly ExampleItem[];
  onChoose(name: string): void;
  /** Copies a link that shows it; false if the browser did not let the app. */
  onCopy(name: string): Promise<boolean>;
};

/** What is shipped to look at; one that is chosen is added to what is here. */
export function Examples({ items, onChoose, onCopy }: Props) {
  const [copied, setCopied] = useState<string | null>(null);
  if (!items.length) return null;
  return (
    <section className="files-examples" aria-label="Examples">
      <p className="k-heading">Examples</p>
      {items.map(({ name, title, detail, counts }) => (
        <RowWithTools
          key={name}
          tools={
            <Button
              aria-label={`Copy link to ${title}`}
              onClick={() => void onCopy(name).then(done => setCopied(done ? name : null))}
            >
              {copied === name ? 'Copied' : 'Copy link'}
            </Button>
          }
        >
          <ListRow title={title} detail={detail} fact={counts} onClick={() => onChoose(name)} />
        </RowWithTools>
      ))}
    </section>
  );
}
