import type { Bank, Project, Row } from '../../generated/contracts.ts';
import { entryOf, makersWord } from '../../model/caseChange.ts';
import { RAILS } from '../../model/power.ts';
import { formatName } from '../../model/rowFormat.ts';

/** One fact about the case that is not the same in both. */
export type CaseChange = { name: string; before?: string; after?: string };
type Facts = Map<string, string>;

const size = ({ widthMm, heightMm, depthMm }: { widthMm: number; heightMm: number; depthMm: number }) =>
  `${widthMm} × ${heightMm} × ${depthMm} mm`;
const position = ({ xMm, yMm, zMm }: Bank) => `${xMm} / ${yMm} / ${zMm} mm`;

/** Facts are found again by the ids of rows and banks, so a new name is one change and not a row that went and one that came. */
function factsOf({ case: of }: Project): Facts {
  const { name, rows, banks, limits } = of,
    word = makersWord(of),
    specification = word?.build;
  const ofRow = ({ id, label, capacityHp, offsetMm, pitchMm, format }: Row, index: number) => [
    [`row ${id} takes`, formatName(format)],
    [`row ${id} name`, label],
    [`row ${id} width`, `${capacityHp} HP`],
    [`row ${id} height`, `${offsetMm} mm`],
    [`row ${id} pitch`, `${pitchMm} mm`],
    [`row ${id} order`, `${index + 1}`],
  ];
  const ofBank = (bank: Bank) => [
    [`bank ${bank.id} name`, bank.label],
    [`bank ${bank.id} angle`, `${bank.tiltDeg}°`],
    [`bank ${bank.id} position`, position(bank)],
    [`bank ${bank.id} depth`, `${bank.wallDepthMm} mm`],
  ];
  return new Map([
    ['name', name],
    ['kind', entryOf(of)?.name ?? 'own case'],
    ...rows.flatMap(ofRow),
    ...banks.flatMap(ofBank),
    ...(specification
      ? [
          ['model', `${specification.manufacturer} ${specification.model}`],
          ['open size', size(specification.openMm)],
          ['closed size', size(specification.closedMm)],
          ['power supplies', `${specification.powerSupplyCount} ${specification.powerSupplyLabel}`],
          ['bus boards', `${specification.busBoardCount}`],
        ]
      : []),
    ...(word?.finish ? [['finish', word.finish]] : []),
    ...RAILS.flatMap(({ rail, name }) =>
      limits?.supplyMa?.[rail] === undefined ? [] : [[`${name} supply`, `${limits.supplyMa[rail]} mA`]],
    ),
    ...(limits?.moduleDepthMm ? [['module depth', `${limits.moduleDepthMm} mm`]] : []),
    ...(limits?.depthAboveSupplyMm ? [['depth above a supply', `${limits.depthAboveSupplyMm} mm`]] : []),
  ] as [string, string][]);
}

export function compareCases(before: Project, after: Project): CaseChange[] {
  if (before.case === after.case) return [];
  const was = factsOf(before),
    is = factsOf(after);
  const labels = new Map<string, string>(
    [before, after].flatMap(({ case: { rows, banks } }) => [
      ...rows.map(({ id, label }) => [`row ${id}`, label] as const),
      ...banks.map(({ id, label }) => [`bank ${id}`, label] as const),
    ]),
  );
  const nameOf = (key: string) => {
    const owner = key.slice(0, key.lastIndexOf(' ')),
      label = labels.get(owner);
    return label ? `${label}, ${key.slice(owner.length + 1)}` : `Case, ${key}`;
  };
  return [...new Set([...was.keys(), ...is.keys()])]
    .filter(key => was.get(key) !== is.get(key))
    .map(key => ({ name: nameOf(key), before: was.get(key), after: is.get(key) }));
}
