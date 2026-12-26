import { Button, Swatch } from '../design';
import type { Workbench } from './api';
import './workbench.css';

/** Says that only some cables are shown, and leads back to all of them. */
export function TagLine({ workbench: { project, tagFilter } }: { workbench: Workbench }) {
  const tags = project.patch.paths.filter(({ id }) => tagFilter.ids.includes(id)),
    count = tagFilter.cables!.size;
  return (
    <div className="tag-line k-solid k-ui" role="status">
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
      <small>{count ? `${count} of ${project.patch.connections.length} cables` : 'No cables'}</small>
      <Button onClick={tagFilter.clear}>Show all</Button>
    </div>
  );
}
