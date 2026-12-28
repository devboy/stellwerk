/** One ESM file with everything in it, so that the released program has nothing to fetch. */
import { join } from 'node:path';
import { build } from 'rolldown';

/** Writes `file` and returns the ids of the modules that went into it. */
export async function bundle(entry: string, file: string) {
  const { output } = await build({
    input: entry,
    platform: 'node',
    // Speed-ups that `ws` takes if they are there; they are native and left out.
    external: ['bufferutil', 'utf-8-validate'],
    resolve: { alias: { '@modelcontextprotocol/server/_shims': join(import.meta.dirname, 'shims.ts') } },
    output: { file, format: 'esm' },
    logLevel: 'warn',
  });
  return output[0].moduleIds;
}
