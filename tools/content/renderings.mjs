import { createHash } from 'node:crypto';

/** The pictures of the app that are committed. History keeps them, so none may show a flyer of others. */
const RENDERINGS = ['web/tools/opening.webp', 'web/tools/preview.jpg', 'docs/screenshot.jpg'];
/** The mark in the wall list of what is the makers' own. */
const OWN = 'own-gigs';

/** Each has beside it, written when it was drawn, what of the wall list hung in the room. */
export function borrowedInRenderings({ files, read, bytes }) {
  return RENDERINGS.filter(file => files.includes(file)).flatMap(file => {
    const beside = `${file}.drawn.json`;
    const problem = message => [{ file, message }];
    if (!files.includes(beside)) return problem('no record of the wall pictures it was drawn with; draw it anew');
    const { sha256, wall } = JSON.parse(read(beside));
    if (sha256 !== createHash('sha256').update(bytes(file)).digest('hex'))
      return problem('changed since its record was written; draw it anew');
    const borrowed = wall.filter(({ group }) => group !== OWN).map(picture => picture.file);
    return borrowed.length ? problem(`drawn with pictures of others: ${borrowed.join(', ')}`) : [];
  });
}
