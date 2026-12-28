import { crc32 } from 'node:zlib';
import { rackOf, type Built, type System } from './system.ts';

/** Where a thing stands on the desk, counted in its own small squares. */
type Place = { x: number; z: number };
export type DeskPlan = {
  racks: readonly { id: string; system: System; built?: Built; place: Place }[];
  gear?: readonly { id: string; model: string; place: Place }[];
  /** `rack/module.jack` or `device.jack` at either end. */
  cables?: readonly { from: string; to: string; color: string }[];
};

function deskEnd(end: string) {
  const [thing, instance, port] = /^(?:([^/]+)\/)?([^.]+)\.(.+)$/.exec(end)!.slice(1);
  return thing ? { thing, instance, port, was: end } : { thing: instance, port, was: end };
}

export type DeskFile = {
  file: Buffer;
  /** The names the app shows for its racks once it stands on the desk. */
  racks: readonly string[];
};

/** A desk as a `.stellwerk` file, the way the app saves one, so that it comes in through the front door. */
export function deskFile({ racks, gear = [], cables = [] }: DeskPlan): DeskFile {
  const built = racks.map(rack => ({ ...rack, ...rackOf(rack.system, rack.built) })),
    modules = [...new Map(built.flatMap(rack => rack.modules).map(module => [module.id, module])).values()],
    listed = new Map(modules.map((module, index) => [module.id, index]));
  const file = archive(
    'stellwerk.json',
    JSON.stringify({
      format: 3,
      kind: 'desk',
      savedAt: '',
      modules,
      // A rack names its modules by their places in the list all racks share.
      racks: Object.fromEntries(
        built.map(({ id, project, modules }) => [id, { modules: modules.map(({ id }) => listed.get(id)!), project }]),
      ),
      names: Object.fromEntries(built.map(({ id, system }) => [id, system.name])),
      desks: [
        {
          format: 1,
          id: `on-${racks[0]!.id}`,
          things: [
            ...racks.map(({ id, place }) => ({ id, rack: id, place })),
            ...gear.map(({ id, model, place }) => ({ id, gear: model, place })),
          ],
          cables: cables.map(({ from, to, color }, index) => ({
            id: `desk-cable-${index + 1}`,
            from: deskEnd(from),
            to: deskEnd(to),
            color,
          })),
        },
      ],
    }),
  );
  return { file, racks: built.map(({ system }) => system.name) };
}

/** One file in a zip archive, stored as it is. */
function archive(name: string, text: string): Buffer {
  const content = Buffer.from(text),
    called = Buffer.from(name),
    /** What the head of the file and the directory say alike. */
    facts = Buffer.alloc(26);
  facts.writeUInt16LE(20, 0);
  facts.writeUInt32LE(crc32(content), 10);
  facts.writeUInt32LE(content.length, 14);
  facts.writeUInt32LE(content.length, 18);
  facts.writeUInt16LE(called.length, 22);
  const head = Buffer.concat([Buffer.from('PK\x03\x04', 'latin1'), facts, called]),
    listed = Buffer.concat([Buffer.from('PK\x01\x02\x14\x00', 'latin1'), facts, Buffer.alloc(14), called]),
    end = Buffer.alloc(22);
  end.write('PK\x05\x06', 'latin1');
  end.writeUInt16LE(1, 8);
  end.writeUInt16LE(1, 10);
  end.writeUInt32LE(listed.length, 12);
  end.writeUInt32LE(head.length + content.length, 16);
  return Buffer.concat([head, content, listed, end]);
}
