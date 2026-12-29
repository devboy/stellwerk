import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { apart, type Jack } from '../../smoke/hand.ts';
import { ROOT } from '../../smoke/scenario.ts';
import { prepare, scene } from '../scene.ts';
import { freeJacks } from '../standing.ts';
import type { Visitor } from '../visitor.ts';
import type { Walk, Walker } from '../walk.ts';

const json = async (...path: string[]) => JSON.parse(await readFile(join(ROOT, 'data', ...path), 'utf8'));

/** Which jacks of the first rack are outputs, by the library. */
async function outputsOf(rack: string): Promise<Map<string, boolean>> {
  const { instances } = (await json('examples', rack, 'rack.json')) as {
    instances: { id: string; definitionId: string }[];
  };
  const jacks = await Promise.all(
    instances.map(async ({ id, definitionId }) => {
      const { ports } = (await json('library', definitionId, 'module.json')) as {
        ports: { id: string; direction: string }[];
      };
      return ports.map(port => [`${id} ${port.id}`, port.direction === 'out'] as const);
    }),
  );
  return new Map(jacks.flat());
}

/** Takes a cable, with one end in that jack if there is one, and says which rings are drawn once they all are. */
async function ringsFor(visitor: Visitor, jack?: Jack) {
  const { page, hand } = visitor;
  if (jack?.port === 'hdmi') {
    // Its cable is in already: the first click chooses it, the second takes it out.
    await hand.click(jack.at!);
    await page.waitForTimeout(1000);
    if (!(await hand.report()).holding) await hand.click(jack.at!);
  } else {
    await hand.takeCable();
    if (jack) await hand.click(jack.at!);
  }
  await hand.until(async () => {
    const { kind, cable } = (await visitor.state()).hand;
    return kind === 'cable' && (!jack || jack.port === 'hdmi' || cable?.from);
  }, 'the jack takes no cable');
  await page.mouse.move(900, 760, { steps: 3 });
  await page.waitForTimeout(1500);
  const rings = await scene(page).rings();
  await page.keyboard.press('Escape');
  await hand.emptied();
  await hand.atRest();
  return rings;
}

/** Whole around all but outputs, broken around those, for every jack the library knows. */
async function forms({ check, visit }: Walker) {
  const visitor = await visit({ prepare, device: { deviceScaleFactor: 2 } }),
    { hand, page, stepBack } = visitor,
    outputs = await outputsOf('night-shift');
  await stepBack();
  for (const from of [undefined, ['maths', 'out3'], ['vca', 'in4']] as const) {
    const { asked, drawn } = await ringsFor(visitor, from && (await hand.settled(from[0], from[1]))),
      jacks = await hand.jacks();
    const known = drawn.flatMap(({ at, broken }) => {
      const jack = jacks.find(({ world }) => apart(world, at) < 4),
        output = jack && outputs.get(`${jack.thing} ${jack.port}`);
      return output === undefined ? [] : [{ jack: `${jack!.thing} ${jack!.port}`, right: output === broken }];
    });
    check(drawn.length === asked && known.length > 30, 'every jack the cable goes into has its ring', {
      asked,
      drawn: drawn.length,
    });
    const wrong = known.filter(({ right }) => !right);
    check(!wrong.length, 'rings are whole around inputs and broken around outputs', wrong.slice(0, 8));
  }
  check(!(await scene(page).rings()).asked, 'no ring is left once the cable is put back');
  await visitor.close();
}

/** Few rings first and then many, and the other way round: all are drawn each time. */
async function orders({ check, visit }: Walker) {
  for (const order of [
    ['few', 'many'],
    ['many', 'few', 'many'],
  ] as const) {
    const visitor = await visit({ prepare, hash: '#example=vile-tensor' }),
      { hand, page } = visitor;
    await page.getByRole('button', { name: 'Vile Tensor Drums', exact: true }).click();
    await hand.atRest();
    const counts = { few: 0, many: 0 };
    for (const which of order) {
      const jack =
        which === 'few'
          ? (await hand.jacks()).find(({ port, at }) => port === 'hdmi' && at)
          : (await freeJacks(visitor, ({ thing, port }) => thing.startsWith('drums') && /out/i.test(port)))[0];
      const { asked, drawn } = await ringsFor(visitor, jack);
      counts[which] = asked;
      check(asked > 0 && drawn.length === asked, 'every ring is drawn, however many there were before', {
        order,
        which,
        asked,
        drawn: drawn.length,
      });
    }
    check(counts.few < counts.many, 'a cable of its own kind rings only sockets of its kind', counts);
    await visitor.close();
  }
}

export const rings: Walk = {
  about: 'Rings around jacks',
  async walk(walker) {
    await forms(walker);
    await orders(walker);
  },
};
