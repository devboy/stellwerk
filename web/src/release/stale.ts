/** What browsers and Vite say when a part of the app can't be fetched any more. */
const FETCH_FAILED =
  /dynamically imported module|Importing a module script failed|Unable to preload CSS|not a valid JavaScript MIME type/i;

/** Whether this failure of a part means that a new version has taken the old one's files away. */
export const isStaleBuild = (cause: unknown, online: boolean): boolean =>
  online && cause instanceof Error && FETCH_FAILED.test(cause.message);
