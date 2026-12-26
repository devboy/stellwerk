// The colour of a face's panel, which the app shows until the picture of the face is there.
import { dressed } from './compose.mjs';
import { PLAIN_PANEL } from './style.mjs';

export const toneOf = (description, look) => dressed(description ?? {}, look).panel?.color ?? PLAIN_PANEL.color;
