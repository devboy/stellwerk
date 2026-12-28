/** Puts the bridge together on this process's stdio and ends it when the agent's program does. */
import { serveStdio } from '@modelcontextprotocol/server/stdio';
import { realClock } from './clock.ts';
import { loopbackListener } from './listener.ts';
import { mcpServer } from './mcp.ts';
import { createSession, type Times } from './session.ts';
import type { EditList } from './tools.ts';

type Settings = { ports: readonly number[]; origins: readonly string[]; version: string; times?: Times };

export function runBridge(list: EditList, { ports, origins, version, times }: Settings) {
  const session = createSession(realClock, loopbackListener(realClock, ports, origins), times);
  const report = (error: Error) => console.error(`stellwerk-mcp: ${error.message}`);
  const stdio = serveStdio(() => mcpServer(list, session, version), { onerror: report });

  let ending = false;
  const end = () => {
    if (ending) return;
    ending = true;
    session.close();
    void stdio.close().catch(report);
    process.stdin.destroy();
    // Nothing should keep the process now; if something does, the agent's program is not kept waiting.
    setTimeout(() => process.exit(), 1_000).unref();
  };
  process.stdin.once('end', end);
  process.stdin.once('close', end);
  process.once('SIGINT', end);
  process.once('SIGTERM', end);
  process.stdout.once('error', end);
}
