/** Starts the bridge as a command: what it was called with, and the app's own list of edits. */
import manifest from '../package.json' with { type: 'json' };
import { EDITS, jsonSchemaOf } from '../src/model/edits/list.ts';
import { HELP, readArgs } from './args.ts';
import { runBridge } from './run.ts';
import type { Times } from './session.ts';

export function startBridge(settings: { ports: readonly number[]; times?: Times }) {
  const args = readArgs(process.argv.slice(2));
  if ('error' in args) {
    console.error(`stellwerk-mcp: ${args.error}\n\n${HELP}`);
    process.exitCode = 2;
  } else if (args.help) process.stdout.write(HELP);
  else
    runBridge(
      { edits: EDITS, schemaOf: jsonSchemaOf },
      { ...settings, origins: args.origins, version: manifest.version },
    );
}
