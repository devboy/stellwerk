import type { Plugin } from 'vite';
import { sourceAndLicences } from './text.ts';

/** Puts licences.txt into every build, for the "Source and licences" link of the page. */
export const licences = (): Plugin => ({
  name: 'licences',
  generateBundle() {
    this.emitFile({ type: 'asset', fileName: 'licences.txt', source: sourceAndLicences() });
  },
});
