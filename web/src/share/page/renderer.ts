import { loadPart } from '../../loading/parts.ts';

/** What turns a page into text. It is large and only needed to write one, so it comes apart from the app. */
export const pageRenderer = () => loadPart(() => import('react-dom/server.browser'));
