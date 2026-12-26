import type { Project } from '../../generated/contracts';
import type { Step, StepEnd } from '../model/steps';
import { isTiny, JackCloseUp } from './JackCloseUp';

/** About as much as fits beside the other end on one line. */
const LONG = 21;
const isLong = ({ module, name }: { module: string; name: string }) => module.length + name.length > LONG;

/** More than two lines. */
const LONG_NOTE = 170;
export const isLongNote = (note: string | undefined) => (note?.length ?? 0) > LONG_NOTE;

/** The jack is what he looks for at the rack, so it stays large and a long module name makes way above it. */
function End({ module, name, place, stacked }: { module: string; name: string; place?: string; stacked: boolean }) {
  return (
    <span className="guide-end" data-stacked={stacked || undefined}>
      <span className="guide-end__module">{module}</span> <strong>{name}</strong>
      {place && <small>{place}</small>}
    </span>
  );
}

const ROLE = { output: 'Output', input: 'Input' } as const;

/** A piece of the cable itself, hanging a little. Where the signal runs one way, it ends in an arrow. */
const CableBetween = ({ color = 'currentColor', directed }: { color?: string; directed: boolean }) => (
  <svg className="guide-cable" viewBox="0 0 90 30" aria-hidden="true">
    <path d={directed ? 'M3 6C22 30 58 32 80 12' : 'M3 6C24 30 66 30 87 6'} stroke={color} />
    {directed && <path d="M67.5 10.5 81.5 10.8 82 24.8" stroke={color} />}
  </svg>
);

const FIRST: Partial<Record<Step['kind'], string>> = { unplug: 'Unplug' };

/** The one thing to do now, readable from two metres away. */
export function GuideWords({
  step: { key, kind, ends, setting, title, detail, color, tags, note, instanceIds },
  project,
  wholeNote,
}: {
  step: Step;
  project: Project;
  wholeNote: boolean;
}) {
  const cableEnd = (end: StepEnd) => (
    <span className="guide__side">
      {isTiny(project, instanceIds, end.jack.instanceId) && (
        <JackCloseUp project={project} jack={end.jack} color={color} />
      )}
      <End
        module={end.module}
        name={end.name}
        place={[end.role && ROLE[end.role], end.place].filter(Boolean).join(' · ')}
        stacked={ends!.some(isLong)}
      />
    </span>
  );
  return (
    <div key={key} className="guide__words" aria-live="polite" data-testid="guide-step" data-step={key}>
      {FIRST[kind] && <p className="k-title">{FIRST[kind]}</p>}
      {ends ? (
        <p className="guide__line">
          {cableEnd(ends[0])}
          <CableBetween
            color={color}
            directed={
              (ends[0].role === 'output' && ends[1].role !== 'output') ||
              (ends[1].role === 'input' && ends[0].role !== 'input')
            }
          />
          <span className="guide__to">to </span>
          {cableEnd(ends[1])}
        </p>
      ) : setting ? (
        <p className="guide__line">
          <End module={setting.module} name={setting.name} place={detail} stacked={isLong(setting)} />
          <span className="guide-end guide-end--value">
            to <strong>{setting.value}</strong>
          </span>
        </p>
      ) : (
        <p className="guide__line">
          <span className="guide-end">
            <strong>{title}</strong>
            {detail && <small>{detail}</small>}
          </span>
        </p>
      )}
      {!!tags?.length && <p className="guide__tags">{tags.join(', ')}</p>}
      {note && (
        <p className="guide__note" data-whole={wholeNote || undefined}>
          {note}
        </p>
      )}
    </div>
  );
}
