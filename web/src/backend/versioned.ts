/** Set at build time from the contents of public/. */
declare const __ASSET_VERSION__: string;

/** A URL for a file from public/ that the browser may keep until the next build that changes one. */
export function versioned(path: string) {
  return path.startsWith('blob:') ? path : `${path}?v=${__ASSET_VERSION__}`;
}
