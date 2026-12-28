import type { Definition, Endpoint, Project } from '../../generated/contracts.ts';
import type { PublicDesk } from './publicDesk.ts';
import { layoutRack } from '../../rack2d/rackLayout.ts';
import { outlinesOf } from '../../rack2d/outlines.ts';
import { pluggedCables, hangingPath } from '../../rack2d/plugs.ts';
import { isPin } from '../../model/leads.ts';
import { concentricControlRings } from '../../hardware/concentricControls.ts';
import { createNames } from '../../model/names.ts';
import { isIndependentPhysicalControl } from '../../hardware/physicalControlBinding.ts';
import { indexProject } from '../../model/projectIndex.ts';
import { blankFace, type BlankFace } from '../../views/blankFace.ts';
import { panelScrews } from '../../hardware/panelScrews.ts';
import { jackName } from '../../model/jackName.ts';
import { panelAssetURL } from '../../client/assets.ts';
import { withoutAddedPictures } from '../../model/moduleLook.ts';

/**
 * Everything a share page may say about a patch. The page is made from this and from nothing else, so what has no field
 * here cannot get out. `publicPatch` fills every field by hand; nothing is copied over as a whole.
 */
export type PublicPatch = {
  title: string;
  text: string;
  rack: PublicRack;
  /** All that the picture of the rack shows, also those without a cable. */
  moduleCount: number;
  /** Each kind that has a cable, once. */
  modules: { maker: string; model: string }[];
  cables: PublicCable[];
  groups: PublicGroup[];
  /** Null for a rack alone. */
  desk: PublicDesk | null;
};
export type PublicCable = {
  from: PublicJack;
  to: PublicJack;
  color: string;
  path: string;
  ends: [Dot, Dot];
  note: string | null;
  /** A clip lead from pin to pin, which is drawn thinner. */
  clip?: true;
};
export type PublicJack = { module: string; jack: string };
export type PublicGroup = {
  name: string;
  color: string;
  /** Positions in `cables`. */ cables: number[];
  note: string | null;
};
export type PublicRack = { box: Box; body: Box; rows: Box[]; desk: Box | null; panels: PublicPanel[] };
export type PublicPanel = Box & {
  /** `missing` is the blank panel of a module that is not there. */
  shade: 'dark' | 'light' | 'metal' | 'plain' | 'missing';
  turned: boolean;
  shapes: Shape[];
  /** The model, if the module is part of the patch. */
  name: string | null;
  /** Which faceplate picture belongs here, counted from 0; null where there is none and the shapes are drawn. */
  picture: number | null;
  /** What a missing module says about itself, if it is part of the patch. */
  blank: BlankFace | null;
};
export type Shape =
  | ({ kind: 'jack' | 'pin' | 'knob' | 'ring' | 'button' | 'screw' } & Dot)
  | ({ kind: 'slot'; /** Turned clockwise about its middle, in degrees. */ turn?: number } & Box);
export type Box = { x: number; y: number; width: number; height: number };
export type Dot = { x: number; y: number; radius: number };

export type PublicChoice = {
  title: string;
  text: string;
  addedPictures: boolean;
  notes: boolean;
  desk?: PublicDesk | null;
};

/** What the person is told before exporting, field by field. Kept beside the type it describes. */
export const EXPORTED_FIELDS: readonly {
  what: string;
  when: 'always' | 'addedPictures' | 'notes' | 'desk';
  /** The very words, where they come from the project. */ words?(patch: PublicPatch): string[];
}[] = [
  { what: 'Title and description, as you type them', when: 'always' },
  {
    what: 'Maker and model of every module that has a cable',
    when: 'always',
    words: ({ modules }) => modules.map(({ maker, model }) => `${maker} ${model}`),
  },
  { what: 'Each cable: its colour and the two jacks it connects', when: 'always' },
  {
    what: 'Each tag: its name and colour',
    when: 'always',
    words: ({ groups, desk }) => [
      ...new Set([...groups.map(({ name }) => name), ...(desk?.cables.flatMap(({ tags }) => tags) ?? [])]),
    ],
  },
  {
    what: 'Maker and model of the gear on the desk, and its cables',
    when: 'desk',
    words: ({ desk }) => desk?.gear.map(({ maker, model }) => `${maker} ${model}`) ?? [],
  },
  {
    what: 'A drawing of the rack: size and place of panels, jacks and knobs, without names for unused modules',
    when: 'always',
  },
  { what: 'The pictures or the film you choose', when: 'always' },
  { what: 'The faceplates of all modules, including ones without a cable', when: 'always' },
  { what: 'The pictures you added to modules', when: 'addedPictures' },
  {
    what: 'Your notes on cables and tags',
    when: 'notes',
    words: ({ cables, groups }) => [...cables, ...groups].flatMap(({ note }) => note ?? []),
  },
];
export const NEVER_EXPORTED =
  'Notes on modules, sources, file paths and internal ids are never part of it, and of your other racks only what the pictures and the desk cables show.';

const DEFAULT_COLOR = '#e3a85c';
const EDGE_MM = 12;
const rounded = (value: number) => Math.round(value * 100) / 100;
const boxOf = ({ x, y, width, height }: Box): Box => ({
  x: rounded(x),
  y: rounded(y),
  width: rounded(width),
  height: rounded(height),
});
const colorOf = (color: string | undefined) => (/^#[0-9a-f]{6}$/i.test(color ?? '') ? color! : DEFAULT_COLOR);

function shadeOf({ finish = '', standIn }: Definition): PublicPanel['shade'] {
  if (standIn) return 'missing';
  if (/black|dark|charcoal/i.test(finish)) return 'dark';
  if (/silver|aluminium|aluminum|natural|brushed/i.test(finish)) return 'metal';
  return /white|cream|ivory/i.test(finish) ? 'light' : 'plain';
}

function shapesOf(definition: Definition): Shape[] {
  const outlines = outlinesOf(definition),
    rings = concentricControlRings(definition.controls);
  const jacks = definition.ports.flatMap((port): Shape[] => {
    const own = outlines.ports.get(port.id);
    return own?.body.shape === 'circle'
      ? [
          {
            kind: isPin(port) ? 'pin' : 'jack',
            x: rounded(own.xMm),
            y: rounded(own.yMm),
            radius: rounded(own.body.radiusMm),
          },
        ]
      : [];
  });
  const controls = definition.controls.filter(isIndependentPhysicalControl).flatMap((control): Shape[] => {
    const own = outlines.controls.get(control.id);
    if (!own) return [];
    const { xMm, yMm, body } = own;
    if (body.shape === 'rect') {
      const box = boxOf({
        x: xMm - body.halfWidthMm,
        y: yMm - body.halfHeightMm,
        width: body.halfWidthMm * 2,
        height: body.halfHeightMm * 2,
      });
      return [{ kind: 'slot', ...box, ...(body.angleDeg ? { turn: body.angleDeg } : {}) }];
    }
    const kind =
      control.kind === 'button' || control.kind === 'touchpoint'
        ? 'button'
        : (rings.get(control.id)?.innerRadiusMm ?? 0) > 0
          ? 'ring'
          : 'knob';
    return [{ kind, x: rounded(xMm), y: rounded(yMm), radius: rounded(body.radiusMm) }];
  });
  // Outer rings first, so the knob in the middle stays on top.
  const screws = definition.standIn
    ? panelScrews(definition).map(({ x, y }): Shape => ({ kind: 'screw', x: rounded(x), y: rounded(y), radius: 2.4 }))
    : [];
  return [
    ...screws,
    ...jacks,
    ...controls.sort(
      (a, b) =>
        Number(b.kind === 'ring') - Number(a.kind === 'ring') ||
        ('radius' in b && 'radius' in a ? b.radius - a.radius : 0),
    ),
  ];
}

export type PublicExport = {
  patch: PublicPatch;
  /** The faceplates its panels refer to, in order. They are pictures to be copied, not text to be shown. */ faceplates: Definition[];
};

export function publicPatch(project: Project, choice: PublicChoice): PublicExport {
  const layout = layoutRack(project),
    names = createNames(project),
    { instances, definitionOf } = indexProject(project),
    plugged = pluggedCables(project, layout.modules);
  const used = new Set(plugged.flatMap(({ cable: { from, to } }) => [from.instanceId, to.instanceId])),
    faceplates: Definition[] = [];
  const jackOf = ({ instanceId, portId }: Endpoint): PublicJack => ({
    module: definitionOf(instanceId) ? names.module(instanceId) : '',
    jack: jackName(definitionOf(instanceId), portId),
  });
  const noteOf = (note: string | undefined) => (choice.notes && note?.trim() ? note.trim() : null);
  const pictureOf = (definition: Definition) => {
    const shown = choice.addedPictures ? definition : withoutAddedPictures(definition);
    if (!panelAssetURL(shown)) return null;
    const known = faceplates.indexOf(shown);
    return known >= 0 ? known : faceplates.push(shown) - 1;
  };
  const panels = [...layout.modules].flatMap(([instanceId, bounds]): PublicPanel[] => {
    const definition = definitionOf(instanceId);
    // An unused module on the desk is no part of the picture; one in the rack is, but without its name.
    if (!definition || (!used.has(instanceId) && layout.deskItems.some(({ id }) => id === instanceId))) return [];
    return [
      {
        ...boxOf(bounds),
        shade: shadeOf(definition),
        turned: instances.get(instanceId)?.rotationDeg === 180,
        shapes: shapesOf(definition),
        name: used.has(instanceId) ? names.module(instanceId) : null,
        picture: pictureOf(definition),
        blank: definition.standIn && used.has(instanceId) ? blankFace(definition, 'Panel not available') : null,
      },
    ];
  });
  const places = new Map(plugged.map(({ cable }, index) => [cable.id, index])),
    onDesk = layout.deskItems.some(({ id }) => used.has(id)),
    outer = onDesk ? layout.content : layout.caseBounds;
  const modules = new Map<string, { maker: string; model: string }>();
  for (const id of used) {
    const definition = definitionOf(id);
    if (definition) modules.set(definition.id, { maker: definition.manufacturer, model: definition.model });
  }
  return {
    faceplates,
    patch: {
      desk: choice.desk ?? null,
      title: choice.title.trim(),
      text: choice.text.trim(),
      rack: {
        box: boxOf({
          x: outer.x - EDGE_MM,
          y: outer.y - EDGE_MM,
          width: outer.width + 2 * EDGE_MM,
          height: outer.height + 2 * EDGE_MM,
        }),
        body: boxOf(layout.caseBounds),
        rows: layout.rows.map(({ bounds }) => boxOf(bounds)),
        desk: onDesk ? boxOf(layout.deskBounds) : null,
        panels,
      },
      moduleCount: panels.length,
      modules: [...modules.values()],
      cables: plugged.map(({ cable, from, to }) => ({
        from: jackOf(cable.from),
        to: jackOf(cable.to),
        color: colorOf(cable.color),
        path: hangingPath(from, to).replace(/-?\d+\.\d+/g, number => String(rounded(Number(number)))),
        ends: [from, to].map(({ at, radius }) => ({ x: rounded(at.x), y: rounded(at.y), radius: rounded(radius) })) as [
          Dot,
          Dot,
        ],
        note: noteOf(cable.annotation),
        ...(from.pin && to.pin && { clip: true as const }),
      })),
      groups: project.patch.paths.flatMap(({ label, color, connectionIds, annotation }) => {
        const cables = connectionIds.flatMap(id => places.get(id) ?? []);
        return cables.length ? [{ name: label, color: colorOf(color), cables, note: noteOf(annotation) }] : [];
      }),
    },
  };
}
