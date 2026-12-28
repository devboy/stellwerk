/** Prints the names of the pictures that every change is held against, for the jobs that take one each. */
import { SCENES } from './scenes.ts';

console.log(JSON.stringify(SCENES.filter(({ quick }) => quick).map(({ name }) => name)));
