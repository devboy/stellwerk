// Where the trailer and everything it is made of lie. Nothing of it belongs in the repository.
import { join, resolve } from 'node:path';

export const REPOSITORY = join(import.meta.dirname, '../../..');
/** TRAILER_OUT names another folder, a relative one from the repository. */
export const OUT = resolve(REPOSITORY, process.env.TRAILER_OUT || 'build/trailer');
/** What is made on the way. */
export const WORK = join(OUT, 'work');
/** What has been filmed, by the name of its shot. */
export const takeFolder = (name: string) => join(OUT, 'takes', name);
