/** Why nothing may be changed just now, or null. */
export function whyNotNow({
  opening,
  visit,
  shown,
  needsReload,
  recovering,
}: {
  /** The name of what is being opened. */
  opening: string | null;
  /** What is on the screen is someone else's, visited. */
  visit: boolean;
  /** Another state of the project is only being looked at. */
  shown: boolean;
  needsReload: boolean;
  /** An unsaved change is waiting. */
  recovering: boolean;
}): string | null {
  if (opening !== null) return `Opening ${opening}`;
  if (visit) return 'Make it yours first';
  if (shown) return 'This is only a look at another state';
  if (needsReload) return 'The project has to be loaded again first';
  return recovering ? 'An unsaved change is waiting' : null;
}
