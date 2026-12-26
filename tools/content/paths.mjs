import { matches } from './text.mjs';

const HOME_FOLDER = /(?<![\w.])(?:\/Users|\/home)\/[\w.-]+\/|[A-Z]:\\{1,2}Users\\{1,2}[\w.-]+\\/g;

/** Pictures and models can carry such a path too, so binary files are searched as well. */
export const absolutePaths = repository =>
  matches(repository, () => true, HOME_FOLDER, 'absolute path of a computer', { binary: true });
