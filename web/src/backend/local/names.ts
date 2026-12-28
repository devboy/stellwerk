/**
 * The names this browser keeps its data and its windows under. None of them may change: the browser finds what a user has
 * by these names, so a new one starts empty and the old data is lost. A test pins each to its name.
 */

/** The database of the records, the pictures of the user and the last answers. */
export const SITE_DATABASE = 'stellwerk';
/** The database of the undo history, which lives across reloads. */
export const HISTORY_DATABASE = 'stellwerk-history';
/** The channel on which the windows of this site tell each other of a change. */
export const SITE_CHANNEL = 'stellwerk';
/** The lock that keeps one change of the site at a time, across its windows. */
export const SITE_LOCK = 'stellwerk';
/** The key of the rack a window had open, in the session and in the browser's own storage. */
export const OPEN_RACK_KEY = 'stellwerk.openRack';
/** The key of the desk by itself that a window had in view, in the same two places. */
export const OPEN_DESK_KEY = 'stellwerk.openDesk';
