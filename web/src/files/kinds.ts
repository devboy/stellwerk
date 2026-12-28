/** The one list of what a file can be: what is said when it is found, and what is done with it or instead. */
import type { FileIdentity } from '../generated/contracts.ts';
import { counted } from '../model/counted.ts';

export type FileKind = FileIdentity['kind'];

type Words = {
  /** What was found, in a few plain words. */
  found(file: FileIdentity): string;
  /** What the button says that goes on with it. A file without one can't be opened. */
  go?: string;
  /** What there is to do instead, or to know before going on. */
  then: string;
  /** It may bring a rack that could stand beside the one on the desk. */
  rack?: true;
};

const named = (what: string, { name }: FileIdentity) => (name ? `${what} “${name}”` : what);

export const KINDS: Readonly<Record<FileKind, Words>> = {
  rack: {
    found: file => `${named('A rack', file)} with ${counted(file.modules ?? 0, 'module')}`,
    go: 'Open it',
    then: 'If you have it already, you see what differs before anything changes.',
    rack: true,
  },
  desk: {
    found: file =>
      `${named('A desk', file)} with ${file.racks ? `${counted(file.racks, 'rack')} and ` : ''}${counted(file.devices ?? 0, 'device')}`,
    go: 'Open it',
    then: 'What you have already is shown beside it before anything changes.',
  },
  everything: {
    found: file => `Everything from another browser or computer: ${counted(file.racks ?? 0, 'rack')}`,
    go: 'Replace what is here…',
    then: 'It takes the place of every rack and saved patch here. You are asked first.',
  },
  project: {
    found: file => `${named('A rack as a project file', file)}, with ${counted(file.modules ?? 0, 'module')}`,
    go: 'Open it',
    then: 'It comes in as a new rack.',
    rack: true,
  },
  modulargrid: {
    found: file => `A rack from ModularGrid with ${counted(file.modules ?? 0, 'module')}`,
    go: 'Set up the rack',
    then: 'You choose its case next.',
    rack: true,
  },
  modules: {
    found: file => `A module file with ${counted(file.modules ?? 0, 'module')}`,
    go: 'Look inside',
    then: 'You choose what comes into your library.',
  },
  picture: {
    found: () => 'A picture',
    then: 'To use it as a faceplate, open the module in the library and choose it there.',
  },
  newer: {
    found: () => 'A file from a newer Stellwerk',
    then: 'Reload the page and open it again.',
  },
  broken: {
    found: () => 'A file that cannot be read',
    then: 'It is damaged or cut off. Ask for it again, or export it once more.',
  },
  unknown: {
    found: () => 'A file Stellwerk does not know',
    then: 'It opens .stellwerk files, project files (YAML), ModularGrid data sheets (CSV) and module files.',
  },
};
