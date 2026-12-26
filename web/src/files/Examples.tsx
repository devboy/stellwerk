import { ListRow } from '../design';
import type { ExampleItem } from './exampleList';

/** What is shipped to look at; one that is chosen is added to what is here. */
export function Examples({ items, onChoose }: { items: readonly ExampleItem[]; onChoose(name: string): void }) {
  if (!items.length) return null;
  return (
    <section className="files-examples" aria-label="Examples">
      <p className="k-heading">Examples</p>
      {items.map(({ name, title, detail, counts }) => (
        <ListRow key={name} title={title} detail={detail} fact={counts} onClick={() => onChoose(name)} />
      ))}
    </section>
  );
}
