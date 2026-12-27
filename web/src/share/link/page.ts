import { backend } from '../../backend';

/** Set at build time: where the page without a server is published. */
declare const __PUBLIC_PAGE__: string;

export const publicHost = () => new URL(__PUBLIC_PAGE__).host;

/** A server on one's own computer can't be linked to, so its links open on the published page. */
export const pageOfLinks = () =>
  backend().computer ? __PUBLIC_PAGE__ : `${window.location.origin}${window.location.pathname}`;
