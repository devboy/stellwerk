// Starts the built program on a free port, with a data folder of its own.
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdir, mkdtemp, readFile, rm } from 'node:fs/promises';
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

/** On an empty folder, where the program begins as for a new user. */
export const startServer = () => start(async () => {});

/** On the folder of someone who had kept something, but no rack: they find the small rack everybody began with once. */
export const startEarlierServer = () =>
  start(async folder => void (await mkdir(join(folder, 'planning/passports'), { recursive: true })));

/** Of the example rack only what the cables of the desk go to, and one module that makes noise. */
const FEW = new Set(['bluebox', 'maths']);
type FullRack = {
  definitions: { id: string }[];
  instances: { id: string; definitionId: string }[];
  case: { placements: { instanceId: string }[] };
  patch: { connections: { from: { instanceId: string }; to: { instanceId: string } }[]; paths: unknown[] };
};

/**
 * Leaves two modules in the rack. In software every frame of the full one takes so long that a test
 * in 3D lasts minutes: for one that is about anything but how much is in the rack.
 */
async function withFewModules(starting: Promise<BuiltServer>): Promise<BuiltServer> {
  const server = await starting,
    rack = `${server.url}api/project`,
    stored = await fetch(rack),
    { project } = (await stored.json()) as { project: FullRack },
    few = ({ instanceId }: { instanceId: string }) => FEW.has(instanceId);
  project.instances = project.instances.filter(({ id }) => FEW.has(id));
  project.definitions = project.definitions.filter(({ id }) =>
    project.instances.some(({ definitionId }) => definitionId === id),
  );
  project.case.placements = project.case.placements.filter(few);
  project.patch.connections = project.patch.connections.filter(({ from, to }) => few(from) && few(to));
  // The tags name cables that are gone.
  project.patch.paths = [];
  const kept = await fetch(rack, {
    method: 'PUT',
    headers: {
      'if-match': stored.headers.get('etag')!,
      'content-type': 'application/json',
      // Only the app itself may write.
      'x-stellwerk-write': '1',
      origin: new URL(server.url).origin,
    },
    body: JSON.stringify(project),
  });
  if (kept.ok) return server;
  await server.close();
  throw new Error(`the small rack was refused: ${await kept.text()}`);
}

/** For a new user, with a device on the desk that is cabled to the rack. */
export const startSmallServer = () => withFewModules(startServer());
/** With nothing beside the rack. */
export const startSmallEarlierServer = () => withFewModules(startEarlierServer());

async function start(prepare: (folder: string) => Promise<void>): Promise<BuiltServer> {
  const folder = await mkdtemp(join(tmpdir(), 'stellwerk-smoke-')),
    data = join(folder, 'project.json'),
    address = `127.0.0.1:${await freePort()}`;
  await prepare(folder);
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
