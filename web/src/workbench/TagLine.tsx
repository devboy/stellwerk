import { useRef } from 'react';
import { Button, Swatch } from '../design';
import { countCables, shownCablesWords } from '../model/cableCount';
import { useBarPlace } from '../views/useBarPlace';
import type { Workbench } from './api';
import './workbench.css';

/** Says that only some cables are shown, and leads back to all of them. */
export function TagLine({
  workbench: { project, tags: tagging, tagFilter },
  between,
}: {
  workbench: Workbench;
  /** The cables between things on the desk. */
  between: readonly { id: string }[];
}) {
  const tags = tagging.project.patch.paths.filter(({ id }) => tagFilter.ids.includes(id)),
    bar = useRef<HTMLDivElement>(null);
  useBarPlace(bar);
  return (
    <div ref={bar} className="tag-line k-solid k-ui" role="status">
      <span>Showing</span>
      {tags.map(({ id, label, color }, index) => (
        <span key={id} className="tag-line__tag">
          {index > 0 && <i>+</i>}
          <Swatch color={color} name="" />
          {label}
        </span>
      ))}
      {tagFilter.narrowed && (
        <span className="tag-line__tag">
          {tags.length > 0 && <i>+</i>}
          {tagFilter.narrowed.label}
        </span>
      )}
      <small>{shownCablesWords(countCables(project, between, tagFilter.cables), countCables(project, between))}</small>
      <Button onClick={tagFilter.clear}>Show all</Button>
    </div>
  );
}
