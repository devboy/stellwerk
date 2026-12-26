import { LIGHT } from '../design/scene';
import { SPEAKERS } from '../generated/contracts';
import type { DeskScene } from '../views/desk';
import type { StageSituation } from '../views/stageLight';
import type { Activate } from './anchorKeys';
import type { BoardThing } from './board';
import { GearView } from './GearView';
import { SpeakerView } from './SpeakerView';
import { labelFont, RackScene } from './RackScene';

const NONE: ReadonlySet<string> = new Set();
const AT_REST: StageSituation = { dusk: LIGHT.rest, ids: [], light: 1, chosen: null };

type Props = {
  desk: DeskScene;
  others: readonly BoardThing[];
  scale: number;
  faceplateOpacity: number;
  /** Whether any cables are drawn at rest. */
  cables: boolean;
};

/** Everything on the desk beside the rack at hand. What is done to it is told to the desk. */
export function DeskThings({ desk, others, scale, faceplateOpacity, cables }: Props) {
  return others.map(other => {
    const { id, name } = other.thing;
    const activate: Activate = (target, shift = false) =>
      desk.onDeskClick(
        target.on === 'jack' || target.on === 'control'
          ? { on: target.on, thing: id, instance: other.kind === 'rack' ? target.instanceId : undefined, id: target.id }
          : { on: 'thing', thing: id },
        shift,
      );
    return (
      <g
        key={id}
        className="rack2d-thing"
        data-thing-id={id}
        data-thing-body={id}
        data-thing-kind={other.kind}
        data-testid={`desk-thing-${id}`}
        role="group"
        aria-label={name}
        tabIndex={0}
        onKeyDown={event => {
          if (event.target !== event.currentTarget || (event.key !== 'Enter' && event.key !== ' ')) return;
          event.preventDefault();
          desk.onDeskClick({ on: 'thing', thing: id }, event.shiftKey);
        }}
      >
        {other.kind === 'gear' && other.thing.id === SPEAKERS ? (
          other.layout.parts.map(part => (
            <SpeakerView
              key={part.side}
              part={part}
              chosen={desk.chosen?.thing === SPEAKERS && desk.chosen.id === part.side}
              activate={activate}
            />
          ))
        ) : other.kind === 'gear' ? (
          <GearView
            gear={other}
            chosen={desk.chosen}
            faceplateOpacity={faceplateOpacity}
            devicePixelsPerMm={scale * window.devicePixelRatio}
            labelFontMm={labelFont(scale)}
            activate={activate}
          />
        ) : (
          <RackScene
            project={other.thing.project}
            layout={other.layout}
            modules={other.layout.modules}
            carrying={null}
            scale={scale}
            selectedIds={NONE}
            hand={null}
            selectedCableIds={NONE}
            part={null}
            fitting={[]}
            marks={[]}
            faceplateOpacity={faceplateOpacity}
            cables={{ lit: null, shown: cables ? null : NONE }}
            stage={AT_REST}
            onStage={null}
            activate={activate}
          />
        )}
      </g>
    );
  });
}
