import type { System } from './system.ts';

/**
 * The rack the film builds: a first system with modules people in modular know at a glance. Clock and chance on the left,
 * the two voices in the middle, the way out on the right, and under them what moves and mixes them.
 */
export const FIRST_SYSTEM: System = {
  name: 'First system',
  body: 'skiff',
  hp: 84,
  rows: [
    [
      ['pam', 'alm-busy-circuits/pamelas-pro-workout'],
      ['marbles', 'mutable-instruments/marbles'],
      ['ballista', 'shakmat/ballista-blast'],
      ['vhikk', 'forge-tme/vhikk-x'],
      ['ripples', 'mutable-instruments/ripples'],
      ['links', 'mutable-instruments/links'],
      ['outs', 'intellijel/outs'],
    ],
    [
      ['maths', 'make-noise/maths'],
      ['kinks', 'mutable-instruments/kinks'],
      ['batumi', 'xaoc-devices/batumi'],
      ['ochd', 'divkid/ochd'],
      ['vca', 'intellijel/quad-vca'],
      ['mimeo', 'make-noise/mimeophon'],
      ['beads', 'mutable-instruments/beads'],
    ],
  ],
  patch: [
    { tags: ['clock'], cables: ['pam.out1 > marbles.tClock'] },
    {
      // A whole voice with its own envelope; VCA channel 1 only mixes it.
      tags: ['hits'],
      cables: [
        'marbles.t1 > ballista.gate',
        'marbles.x1 > ballista.v-oct',
        'batumi.aSine > ballista.harmonics-cv',
        'ballista.out > mimeo.inL',
        'mimeo.outL > vca.in1',
      ],
    },
    {
      tags: ['drone'],
      cables: [
        'ochd.lfo1 > vhikk.fuseCv',
        'vhikk.outR > ripples.in1',
        'ripples.lpOut > vca.in4',
        'marbles.t3 > maths.ch1Trig',
        'maths.ch1Unity > vca.cv4',
      ],
    },
    { tags: ['hits', 'drone'], cables: ['vca.out4 > beads.inL', 'beads.outL > outs.inL', 'beads.outR > outs.inR'] },
  ],
};

/** The one that comes to stand beside it: a second voice, played by the clock of the first. */
export const SECOND_SYSTEM: System = {
  name: 'Second voice',
  body: 'skiff',
  hp: 84,
  rows: [
    [
      ['metropolix', 'intellijel/metropolix'],
      ['sto', 'make-noise/sto'],
      ['optomix', 'make-noise/optomix'],
      ['wogglebug', 'make-noise/wogglebug'],
      ['morphagene', 'make-noise/morphagene'],
    ],
  ],
  patch: [
    {
      tags: ['sequence'],
      cables: [
        'metropolix.pitch1 > sto.voct',
        'metropolix.gate1 > optomix.strike1',
        'sto.shapeOut > optomix.in1',
        'optomix.out1 > morphagene.inL',
        'wogglebug.smoothCv > morphagene.slideCv',
      ],
    },
  ],
};
