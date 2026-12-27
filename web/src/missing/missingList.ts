/** The modules the library lacks, as plain text to send to somebody. */
import type { Project } from '../generated/contracts.ts';

export type Missing = { maker: string; name: string; hp: number; count: number };

export const missingList = (modules: readonly Missing[]): string =>
  [
    'Missing in Stellwerk:',
    ...modules.map(
      ({ maker, name, hp, count }) =>
        `${maker || 'No maker named'}, ${name}, ${hp} HP${count > 1 ? ` (× ${count})` : ''}`,
    ),
  ].join('\n');

/** Those of a rack: the plain panels an import left, each kind once. */
export const missingOf = ({ definitions, instances }: Project): Missing[] =>
  definitions
    .filter(({ standIn, imported }) => standIn && imported)
    .flatMap(({ id, manufacturer, model, hp }) => {
      const count = instances.filter(instance => instance.definitionId === id).length;
      return count ? [{ maker: manufacturer, name: model, hp, count }] : [];
    });
