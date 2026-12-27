import { useRef, type RefObject } from 'react';
import { createPortal } from 'react-dom';
import { Button, Swatch } from '../design';
import { countCables, shownCablesWords } from '../model/cableCount';
import { useBarPlace } from '../views/useBarPlace';
import { useRowPlace } from '../views/useRowPlace';
import { SIGNAL_SHEET, type Workbench } from './api';
import './workbench.css';

/** Says that only some cables are shown, and leads back to all of them. */
export function TagLine(props: Props) {
  // The signal world frames its modules once, so there the line goes where no module ever is.
  return props.workbench.sheet === SIGNAL_SHEET ? <FlowTagLine {...props} /> : <HomeTagLine {...props} />;
}

type Props = {
  workbench: Workbench;
  /** The cables between things on the desk. */
  between: readonly { id: string }[];
};

function HomeTagLine(props: Props) {
  const bar = useRef<HTMLDivElement>(null);
  useBarPlace(bar);
  return <Words {...props} bar={bar} />;
}

/** In the row of the bars at the top, or on a narrow window with the tags in the bar under the modules. */
function FlowTagLine(props: Props) {
  const bar = useRef<HTMLDivElement>(null),
    slot = useRowPlace(bar, '[data-flow-showing]'),
    { project, tagFilter } = props.workbench;
  return (
    <>
      <Words {...props} bar={bar} />
      {slot &&
        createPortal(
          <span className="tag-line__folded">
            <small>
              {shownCablesWords(
                countCables(project, props.between, tagFilter.cables),
                countCables(project, props.between),
              )}
            </small>
            <Button onClick={tagFilter.clear}>Show all</Button>
          </span>,
          slot,
        )}
    </>
  );
}

function Words({ workbench: { project, tagFilter }, between, bar }: Props & { bar: RefObject<HTMLDivElement | null> }) {
  const tags = project.patch.paths.filter(({ id }) => tagFilter.ids.includes(id));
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
