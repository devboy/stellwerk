import { NOTHING_PATCHED } from '../model/patched';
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
    { clear } = props.workbench.tagFilter;
  return (
    <>
      <Words {...props} bar={bar} row />
      {slot &&
        createPortal(
          <span className="tag-line__folded">
            <small>{countWords(props)}</small>
            <Button onClick={clear}>Show all</Button>
          </span>,
          slot,
        )}
    </>
  );
}

const countWords = ({ workbench: { rack, tagFilter }, between }: Props) => {
  const project = rack?.project ?? NOTHING_PATCHED;
  return shownCablesWords(countCables(project, between, tagFilter.cables), countCables(project, between));
};

function Words({
  bar,
  row,
  ...props
}: Props & { bar: RefObject<HTMLDivElement | null>; /** It stays in one line, or isn't there. */ row?: boolean }) {
  const { tags: tagging, tagFilter } = props.workbench,
    tags = tagging.project.patch.paths.filter(({ id }) => tagFilter.ids.includes(id));
  return (
    <div ref={bar} className="tag-line k-solid k-ui" data-row={row || undefined} role="status">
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
      <small>{countWords(props)}</small>
      <Button onClick={tagFilter.clear}>Show all</Button>
    </div>
  );
}
