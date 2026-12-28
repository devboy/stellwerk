// A cable end follows the socket it is in, whatever owns the socket: its plug, and what its other end may go into.
import assert from 'node:assert/strict';
import test from 'node:test';
import * as THREE from 'three';
import type { Port, Project } from '../generated/contracts.ts';
import { makesSense, takeNewCable, whyUnpluggable } from '../model/cableInHand.ts';
import { unpluggable } from '../model/cableWords.ts';
import { jack, patched } from '../model/testProject.ts';
import type { CableAnchor } from './cableRoute.ts';
import { endpointKey } from './cableSeats.ts';
import { describePanelHardware } from './hardwareParts.ts';
import { collectSiteAnchors } from './moduleLayer.ts';
import { plugKind, type PlugKind } from './plugShapes.ts';

/** Every socket a port can have, and no socket for the 3.5 mm jack, with the plug that goes in. */
const PLUGS: Readonly<Record<NonNullable<Port['socket']> | 'jack', PlugKind | null>> = {
  jack: null,
  '6.35': 'jack',
  combo: 'jack',
  rca: 'rca',
  bnc: 'rca',
  xlr: 'xlr',
  din: 'din',
  'din-ring': 'din',
  'usb-a': 'usb-a',
  'usb-b': 'usb-b',
  'usb-c': 'usb-c',
  'usb-mini': 'usb-mini',
  'usb-micro': 'usb-micro',
  hdmi: 'hdmi',
  'hdmi-mini': 'hdmi-mini',
  toslink: 'optical',
  pin: 'clip',
};
const ports: Port[] = Object.keys(PLUGS).map((name, index) => ({
  id: name,
  label: name,
  xMm: 5 + index * 8,
  yMm: 20,
  direction: 'both',
  ...(name !== 'jack' && { socket: name as Port['socket'] }),
}));

const base = patched(),
  definition = { ...base.definitions[0]!, id: 'typed', ports };

test('the plug in a module’s jack is the one of its socket', () => {
  const { sites } = describePanelHardware(definition, { values: {} }),
    anchors = new Map<string, CableAnchor>();
  collectSiteAnchors(anchors, 'a', new THREE.Group(), sites);
  for (const [name, plug] of Object.entries(PLUGS))
    assert.equal(plugKind(anchors.get(endpointKey({ instanceId: 'a', portId: name }))!.socket), plug, name);
});

test('a cable from a module’s jack goes only where its plug can, as on gear', () => {
  const project: Project = {
    ...base,
    definitions: [...base.definitions, definition],
    instances: [
      ...base.instances,
      ...['a', 'b'].map(id => ({ ...base.instances[0]!, id: `typed-${id}`, definitionId: 'typed' })),
    ],
  };
  for (const from of ports) {
    const hand = takeNewCable({ instanceId: 'typed-a', portId: from.id }, { color: '#fff' });
    for (const to of ports) {
      const end = { instanceId: 'typed-b', portId: to.id },
        why = unpluggable(from, to);
      assert.equal(whyUnpluggable(project, hand, end), why, `${from.id} to ${to.id}`);
      assert.equal(makesSense(project, hand, end), !why, `${from.id} to ${to.id}`);
    }
  }
  const hdmi = takeNewCable(jack('typed-a.hdmi'), { color: '#fff' });
  assert.equal(makesSense(project, hdmi, jack('typed-b.jack')), false);
  assert.equal(makesSense(project, hdmi, jack('typed-b.hdmi-mini')), true);
});
