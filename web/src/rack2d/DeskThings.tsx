import { memo, useCallback, useRef, useState } from 'react';
import { LIGHT } from '../design/scene';
import { SPEAKERS } from '../generated/contracts';
import type { DeskScene, DeskTarget } from '../views/desk';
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

const EVERY_CABLE = { lit: null, shown: null },
  NO_CABLE = { lit: null, shown: NONE },
  NOTHING: never[] = [];

/** Everything on the desk beside the rack at hand. What is done to it is told to the desk. */
export function DeskThings({ desk, others, scale, faceplateOpacity, cables }: Props) {
  // The desk's answers are new with every change of the scene; a thing is drawn anew only for what changes it.
  const latest = useRef(desk);
  latest.current = desk;
  const [click] = useState(() => (target: DeskTarget, shift: boolean) => latest.current.onDeskClick(target, shift));
  return others.map(other => (
    <DeskThing
      key={other.thing.id}
      other={other}
      chosen={desk.chosen?.thing === other.thing.id ? desk.chosen : null}
      scale={scale}
      faceplateOpacity={faceplateOpacity}
      cables={cables}
      onClick={click}
    />
  ));
}

const DeskThing = memo(function DeskThing({
  other,
  chosen,
  scale,
  faceplateOpacity,
  cables,
  onClick,
}: {
  other: BoardThing;
  chosen: DeskScene['chosen'];
  scale: number;
  faceplateOpacity: number;
  cables: boolean;
  onClick: DeskScene['onDeskClick'];
}) {
  const { id, name } = other.thing;
  const activate: Activate = useCallback(
    (target, shift = false) =>
      onClick(
        target.on === 'jack' || target.on === 'control'
          ? { on: target.on, thing: id, instance: other.kind === 'rack' ? target.instanceId : undefined, id: target.id }
          : { on: 'thing', thing: id },
        shift,
      ),
    [id, other.kind, onClick],
  );
  return (
    <g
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
        onClick({ on: 'thing', thing: id }, event.shiftKey);
      }}
    >
      {/* All of its outline is the thing, the gaps between its faces too. */}
      {id !== SPEAKERS && (
        <rect {...(other.kind === 'gear' ? other.layout.extent : other.layout.caseBounds)} fill="transparent" />
      )}
      {other.kind === 'gear' && id === SPEAKERS ? (
        other.layout.parts.map(part => (
          <SpeakerView key={part.side} part={part} chosen={chosen?.id === part.side} activate={activate} />
        ))
      ) : other.kind === 'gear' ? (
        <GearView
          gear={other}
          chosen={chosen}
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
          fitting={NOTHING}
          marks={NOTHING}
          faceplateOpacity={faceplateOpacity}
          cables={cables ? EVERY_CABLE : NO_CABLE}
          stage={AT_REST}
          onStage={null}
          activate={activate}
        />
      )}
    </g>
  );
});
