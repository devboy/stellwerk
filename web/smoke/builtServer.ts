// Starts the built program on a free port, with a data folder that is empty.
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { createServer, type AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { ROOT, type Served } from './scenario.ts';

export type BuiltServer = Served & {
  /** The rack as the data folder holds it now. */
  project(): Promise<{ case: { placements: { instanceId: string; rowId: string; xHp: number }[] } }>;
};

async function freePort() {
  const server = createServer().listen(0, '127.0.0.1');
  await once(server, 'listening');
  const { port } = server.address() as AddressInfo;
  server.close();
  return port;
}

export async function startServer(): Promise<BuiltServer> {
  const folder = await mkdtemp(join(tmpdir(), 'stellwerk-smoke-')),
    data = join(folder, 'project.json'),
    address = `127.0.0.1:${await freePort()}`;
  const program = spawn(
    join(ROOT, 'build/stellwerk'),
    ['-addr', address, '-data', data, '-cache-dir', join(folder, 'cache'), '-web', join(ROOT, 'web/dist')],
    { stdio: ['ignore', 'inherit', 'inherit'] },
  );
  const exited = once(program, 'exit');
  const close = async () => {
    program.kill();
    await exited;
    await rm(folder, { recursive: true, force: true });
  };
  const url = `http://${address}/`,
    until = Date.now() + 30_000;
  while (
    !(await fetch(url).then(
      ({ ok }) => ok,
      () => false,
    ))
  ) {
    if (program.exitCode !== null || Date.now() > until) {
      await close();
      throw new Error('the server did not start');
    }
    await sleep(50);
  }
  return { url, close, project: async () => JSON.parse(await readFile(data, 'utf8')) };
}
