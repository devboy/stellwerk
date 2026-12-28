// What a walk through the app is: something people do, done with the pointer in the studio as they see it, room and light
// included. The scenarios of `web/smoke` stop a change that breaks the main paths; a walk goes further and takes its time.
import type { Visitor, Visiting } from './visitor.ts';

export type Site = 'now' | 'before';

export type Walker = {
  /** Somebody who opens the page, on a browser of their own. */
  visit(options?: Visiting): Promise<Visitor>;
  /** What has to hold, in words that stay the same from night to night, and what was seen instead. The walk goes on. */
  check(holds: unknown, what: string, seen?: unknown): void;
  /** Puts the page of another day under the address, as an update does. */
  serve(site: Site | string): void;
  /** Where the built page of that day lies. */
  folderOf(site: Site): string;
  /** A folder for what this walk makes. */
  out: string;
};

export type Walk = {
  /** What people do there: it begins the title of what is found. */
  about: string;
  walk(walker: Walker): Promise<void>;
};
