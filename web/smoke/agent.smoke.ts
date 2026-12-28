// An agent at work in the open page: the packed bridge, the page built to take one (`make site VITE_AGENT=1`) and a
// scripted MCP client. It takes the bridges' ports, or those STELLWERK_AGENT_PORTS names.
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { mkdtemp, readdir, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { setTimeout as sleep } from 'node:timers/promises';
import { promisify } from 'node:util';
import { Client } from '@modelcontextprotocol/client';
import { StdioClientTransport } from '@modelcontextprotocol/client/stdio';
import type { Locator, Page } from 'playwright-core';
import { WebSocket } from 'ws';
import { agentUrl, portsNamed } from '../src/agent/wire/protocol.ts';
import { CONNECTED_WHERE } from '../src/agent/words.ts';
import { bundle } from '../bridge/bundle.ts';
import * as words from '../bridge/words.ts';
import { studio } from './app.ts';
import type { Profile } from './profile.ts';
import { ROOT, scenario } from './scenario.ts';
import { serveFolder } from './staticSite.ts';

const BRIDGE = join(ROOT, 'build/bridge/stellwerk-mcp.tgz');
const { STELLWERK_AGENT_PORTS } = process.env;
const PORTS = portsNamed(STELLWERK_AGENT_PORTS);
const COLOUR = '#ff00aa';
/** The same colour as the page computes it. */
const PAINTED = 'rgb(255, 0, 170)';

type Module = { instance: string; rack: string; row?: string; jacks: { id: string; direction: string }[] };
type Desk = {
  modules: Module[];
  cables: {
    id: string;
    color: string;
    tags: string[];
    from: { instance?: string };
    to: { thing: string; instance?: string; port?: string };
  }[];
  devices: { thing: string; sockets: { id: string; direction: string }[] }[];
};

const literally = (text: string) => new RegExp(text.replaceAll(/[$()*+.?[\\\]^{|}]/g, '\\$&'));

/**
 * The released package, run as an agent's program runs it, with a cache of its own. The release takes no settings from
 * outside, so where one is needed the test build of the same bridge runs in its place.
 */
async function bridge(page: string, name = 'claude-code', settings: Record<string, string> = {}) {
  const folder = await mkdtemp(join(tmpdir(), 'stellwerk-agent-'));
  const env = { ...(STELLWERK_AGENT_PORTS && { STELLWERK_AGENT_PORTS }), ...settings };
  let program: string | undefined;
  if (Object.keys(env).length) {
    program = join(folder, 'test-bridge.mjs');
    await bundle(join(ROOT, 'web/bridge/testMain.ts'), program);
  }
  const client = new Client({ name, version: '1.0.0' });
  await client.connect(
    new StdioClientTransport({
      command: program ? process.execPath : 'npx',
      args: [...(program ? [program] : ['-y', `file:${BRIDGE}`]), '--page', page],
      cwd: ROOT,
      env: { PATH: process.env.PATH!, HOME: folder, npm_config_cache: join(folder, 'npm'), ...env },
    }),
  );
  return {
    async call(name: string, given: Record<string, unknown> = {}) {
      const { content, isError = false } = await client.callTool({ name, arguments: given });
      // What the page says comes marked as data of the desk; the mark is taken off.
      const texts = (content as { text: string }[]).map(({ text }) => {
        const lines = text.split('\n');
        return lines[1]?.startsWith('<desk-data-') ? lines.slice(2, -1).join('\n') : text;
      });
      return { isError, texts };
    },
    async close() {
      await client.close();
      await rm(folder, { recursive: true, force: true });
    },
  };
}

type Agent = Awaited<ReturnType<typeof bridge>>;

/** Calls a tool that has to work, and returns what the page said and what it answered with. */
async function done(agent: Agent, name: string, given: Record<string, unknown> = {}) {
  const { isError, texts } = await agent.call(name, given);
  assert.equal(isError, false, `${name}: ${texts.join()}`);
  return texts;
}

/** Settles once a bridge has told this page that it waits for another one. */
function turnedAway(page: Page) {
  return new Promise<void>(resolve =>
    page.on('websocket', socket =>
      socket.on('framereceived', ({ payload }) => String(payload).includes('"other-code"') && resolve()),
    ),
  );
}

/** The browser notes each try that finds nobody listening, or a bridge that already has its page. */
function forgetTries(problems: string[]) {
  const expected = new RegExp(`^console error: WebSocket connection to '(${PORTS.map(agentUrl).join('|')})' failed`);
  problems.splice(0, problems.length, ...problems.filter(problem => !expected.test(problem)));
}

/** Counts settle a moment after the words do. */
async function counts(locator: Locator, count: number) {
  for (let tries = 0; (await locator.count()) !== count && tries < 100; tries++) await sleep(50);
  assert.equal(await locator.count(), count);
}

/** One open tab of the app, with what a person does there to let an agent in. */
function tabOf({ page }: Profile) {
  const sheet = page.getByTestId('agent-sheet'),
    shownCode = sheet.locator('.agent-code__value'),
    modules = page.getByTestId('rack2d').locator('.rack2d-module');
  const openSheet = async () => {
    await page.getByTestId('project-menu').getByRole('button', { name: 'Menu' }).click();
    await page.getByRole('menuitem', { name: 'Connect an agent' }).click();
    await sheet.waitFor();
  };
  return {
    page,
    app: studio(page),
    sheet,
    shownCode,
    modules,
    openSheet,
    /** Lets an agent connect, and returns the code the tab shows. */
    async switchOn() {
      await openSheet();
      await sheet.getByText('Let an agent connect').click();
      return shownCode.innerText();
    },
  };
}

/** The status the bridge answers a page of another origin with, once its port is open. */
async function knockAsStranger() {
  for (let tries = 0; tries < 200; tries++) {
    const status = await new Promise<number | null>(answered => {
      const socket = new WebSocket(agentUrl(PORTS[0]!), { origin: 'https://example.com' });
      socket.on('unexpected-response', (_, response) => {
        response.destroy();
        answered(response.statusCode!);
      });
      socket.on('open', () => answered(101));
      socket.on('error', () => answered(null));
    });
    if (status !== null) return status;
    await sleep(50);
  }
  throw new Error(`nothing listens on port ${PORTS[0]}`);
}

scenario(
  'an agent in the open page',
  () => serveFolder(join(ROOT, 'build/site'), '/stellwerk/'),
  async (site, newProfile) => {
    // 3D stays shut: drawn in software behind the 2D view it only slows everything down.
    const profile = await newProfile({ view: '2D', slow3D: false }),
      { page, app, sheet, shownCode, modules, openSheet, switchOn } = tabOf(profile),
      agent = await bridge(new URL(site.url).origin);
    try {
      await page.goto(site.url);
      await app.see2D();

      // While the port is open for a code, only the page may come in.
      const early = agent.call('connect', { code: '7777-7777' });
      assert.equal(await knockAsStranger(), 403);
      await agent.call('disconnect');
      assert.deepEqual(await early, { isError: true, texts: [words.GIVEN_UP] });

      const away = turnedAway(page);
      const code = await switchOn();
      const mistaken = agent.call('connect', { code: code === '2222-2222' ? '3333-3333' : '2222-2222' });
      await away;
      assert.equal(await shownCode.innerText(), code);
      assert.deepEqual(await agent.call('connect', { code }), { isError: false, texts: [words.CONNECTED] });
      assert.deepEqual(await mistaken, { isError: true, texts: [words.GIVEN_UP] });
      await sheet.getByText('Claude Code is connected').waitFor();
      await sheet.getByText(CONNECTED_WHERE).waitFor();
      await page.keyboard.press('Escape');
      await page.getByRole('button', { name: 'Claude Code connected' }).waitFor();

      const read = async <Value>(name: string, given?: Record<string, unknown>) =>
        JSON.parse((await done(agent, name, given))[0]!) as Value;
      /** Makes a change and waits for the page to say it at its foot, in the words that are its undo title. */
      async function change(name: string, given: Record<string, unknown>) {
        const [said, value] = await done(agent, name, given);
        await app.saved(literally(said!));
        return { said: said!, value: value && (JSON.parse(value) as string) };
      }

      const flat = page.getByTestId('rack2d'),
        cables = flat.locator('.rack2d-cable-wrap'),
        painted = () =>
          flat
            .locator('.rack2d-cable')
            .evaluateAll(
              (paths, colour) => paths.filter(path => getComputedStyle(path).stroke === colour).length,
              PAINTED,
            );

      const desk = await read<Desk>('read_desk');
      const moduleCount = await modules.count(),
        cableCount = await cables.count();
      assert.ok(desk.modules.length && desk.cables.length && moduleCount && cableCount);

      const [found] = await read<{ module: string }[]>('find_modules', { text: 'Steppy', limit: 1 });
      const added = await change('add_module', { module: found!.module });
      await counts(modules, moduleCount + 1);

      const now = await read<Desk>('read_desk');
      const known = new Set(desk.modules.map(({ instance }) => instance));
      const fresh = now.modules.find(({ instance }) => !known.has(instance))!;
      const out = fresh.jacks.find(jack => jack.direction === 'out')!;
      const from = { instance: fresh.instance, jack: out.id };
      const taken = new Set(now.cables.map(({ to }) => `${to.instance} ${to.port}`));
      const to = desk.modules
        .flatMap(({ instance, jacks }) =>
          jacks.filter(jack => jack.direction === 'in').map(jack => ({ instance, jack: jack.id })),
        )
        .find(jack => !taken.has(`${jack.instance} ${jack.jack}`))!;

      const plugged = await change('plug_cable', { from, to, color: COLOUR });
      await counts(cables, cableCount + 1);
      assert.equal(await painted(), 1);
      // The app's own undo takes back what the agent did, under the title the agent was told.
      await app.undo();
      await app.saved(literally(`Undone: ${plugged.said}`));
      await counts(cables, cableCount);
      const again = await change('plug_cable', { from, to, color: COLOUR });
      await counts(cables, cableCount + 1);

      await change('tag_cable', { cables: [again.value], tags: ['Smoke'] });
      const tagged = (await read<Desk>('read_desk')).cables.find(({ id }) => id === again.value)!;
      assert.deepEqual(tagged.tags, ['Smoke']);

      // A cable out of the rack to a device takes the same tag.
      const sockets = new Set(now.cables.map(({ to }) => `${to.thing} ${to.port}`));
      const socket = now.devices
        .find(({ thing }) => thing === 'tr-1000')!
        .sockets.find(({ id, direction }) => direction === 'in' && !sockets.has(`tr-1000 ${id}`))!;
      const between = await change('plug_cable', { from, to: { thing: 'tr-1000', jack: socket.id } });
      await change('tag_cable', { cables: [between.value], tags: ['Smoke'] });
      const both = (await read<Desk>('read_desk')).cables.filter(({ tags }) => tags.includes('Smoke'));
      assert.deepEqual(both.map(({ id }) => id).sort(), [again.value, between.value].sort());
      await change('unplug_cable', { cables: [between.value] });

      await change('unplug_cable', { cables: [again.value] });
      await counts(cables, cableCount);
      await change('remove_module', { instances: [fresh.instance] });
      await counts(modules, moduleCount);

      assert.deepEqual(await agent.call('plug_cable', { from: to, to: { thing: 'tr-1000', jack: 'usbDevice' } }), {
        isError: true,
        texts: ['USB only goes into USB'],
      });
      await counts(cables, cableCount);

      await openSheet();
      await sheet.getByRole('button', { name: 'Cut off' }).click();
      assert.deepEqual(await agent.call('read_desk'), { isError: true, texts: [words.NOT_CONNECTED] });
    } finally {
      await agent.close();
      forgetTries(profile.problems);
    }
  },
);

scenario(
  'two tabs and several agents',
  () => serveFolder(join(ROOT, 'build/site'), '/stellwerk/'),
  async (site, newProfile) => {
    // A profile each keeps their racks apart, so that it shows which tab a change was made in.
    const profiles = [await newProfile({ view: '2D', slow3D: false }), await newProfile({ view: '2D', slow3D: false })],
      [a, b] = profiles.map(tabOf) as [ReturnType<typeof tabOf>, ReturnType<typeof tabOf>],
      origin = new URL(site.url).origin,
      agents: Agent[] = [];
    const start = async (name?: string, settings?: Record<string, string>) => {
      const agent = await bridge(origin, name, settings);
      agents.push(agent);
      return agent;
    };
    /** The agent adds a module; returns once the tab it works in says so. */
    async function addModule(agent: Agent, tab: typeof a) {
      const [found] = JSON.parse((await done(agent, 'find_modules', { text: 'Steppy', limit: 1 }))[0]!) as {
        module: string;
      }[];
      const [said] = await done(agent, 'add_module', { module: found!.module });
      await tab.app.saved(literally(said!));
    }
    try {
      for (const tab of [a, b]) {
        await tab.page.goto(site.url);
        await tab.app.see2D();
      }
      const claude = await start(),
        codex = await start('codex-mcp-client');
      const away = turnedAway(a.page);
      const codeA = await a.switchOn(),
        codeB = await b.switchOn();
      assert.notEqual(codeA, codeB);
      const [before, beforeB] = [await a.modules.count(), await b.modules.count()];

      // B stands still until A has reached the bridge and been turned away: its next script waits in the debugger. A
      // frozen page would not do, as a visible one goes on running its timers.
      const devtools = await b.page.context().newCDPSession(b.page);
      await devtools.send('Debugger.enable');
      await devtools.send('Debugger.pause');
      const connecting = claude.call('connect', { code: codeB });
      await away;
      await devtools.send('Debugger.disable');
      assert.deepEqual(await connecting, { isError: false, texts: [words.CONNECTED] });
      await b.sheet.getByText('Claude Code is connected').waitFor();
      assert.equal(await a.shownCode.innerText(), codeA);
      await addModule(claude, b);
      await counts(b.modules, beforeB + 1);
      await counts(a.modules, before);

      assert.deepEqual(await codex.call('connect', { code: codeA }), { isError: false, texts: [words.CONNECTED] });
      await a.sheet.getByText('Codex is connected').waitFor();
      await addModule(codex, a);
      await counts(a.modules, before + 1);
      await counts(b.modules, beforeB + 1);

      // One that gives up on a code after a few seconds instead of ten minutes.
      const late = await start('omp-coding-agent', { STELLWERK_AGENT_PAIRING_MS: '5000' });
      assert.deepEqual(await late.call('connect', { code: codeB }), { isError: true, texts: [words.NO_SUCH_PAGE] });
      await b.sheet.getByText('Claude Code is connected').waitFor();

      await a.sheet.getByRole('button', { name: 'Cut off' }).click();
      assert.deepEqual(await codex.call('read_desk'), { isError: true, texts: [words.NOT_CONNECTED] });
      await b.sheet.getByText('Claude Code is connected').waitFor();
      await addModule(claude, b);
      await counts(b.modules, beforeB + 2);
      await counts(a.modules, before + 1);
    } finally {
      await Promise.all(agents.map(agent => agent.close()));
      for (const { problems } of profiles) forgetTries(problems);
    }
  },
);

/** Every script of a built page, as one text. */
async function scripts(folder: string) {
  const assets = join(folder, 'assets');
  const names = (await readdir(assets)).filter(name => name.endsWith('.js'));
  return (await Promise.all(names.map(name => readFile(join(assets, name), 'utf8')))).join('\n');
}

/** What only the feature brings along: its words, and the port it would connect to. */
const TRACES = ['Connect an agent', 'agent-sheet', String(PORTS[0])];

test(
  'a page built without the flag has no menu entry and nothing that could connect',
  { timeout: 300_000 },
  async () => {
    const folder = await mkdtemp(join(tmpdir(), 'stellwerk-without-agent-'));
    try {
      const { VITE_AGENT: _, VITE_TEST_HOOKS: __, VITE_AGENT_PORTS: ___, ...env } = process.env;
      await promisify(execFile)(
        'npm',
        ['--prefix', 'web', 'run', 'build', '--', '--mode', 'static', '--outDir', folder, '--emptyOutDir'],
        { cwd: ROOT, env, maxBuffer: 16 * 1024 * 1024 },
      );
      const [without, offered] = await Promise.all([scripts(folder), scripts(join(ROOT, 'build/site'))]);
      for (const trace of TRACES) {
        assert.ok(offered.includes(trace), `the page built with the flag lacks "${trace}"`);
        assert.ok(!without.includes(trace), `the page built without the flag has "${trace}"`);
      }
    } finally {
      await rm(folder, { recursive: true, force: true });
    }
  },
);
