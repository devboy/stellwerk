import assert from 'node:assert/strict';
import test from 'node:test';
import { matchModule, type ModuleText } from './moduleMatch.ts';

const module = (names: string[], maker: string, description = '', kinds: ModuleText['kinds'] = []): ModuleText => ({
  names,
  maker,
  kinds,
  description,
});
const ripples = module(['Ripples (2020)'], 'Mutable instruments', 'Liquid filter');

test('a word that begins a kind finds the module by it, singular or plural, with no excerpt', () => {
  const drum = module(['Kick'], 'Maker', 'A kick voice', ['drum']);
  assert.equal(matchModule(['drum'], drum)!.field, 'kind');
  assert.equal(matchModule(['drums'], drum)!.field, 'kind');
  assert.equal(matchModule(['dr'], drum)!.excerpt, null);
  assert.equal(matchModule(['utilities'], module(['A'], 'B', '', ['utility']))!.field, 'kind');
  assert.equal(matchModule(['vca'], module(['A'], 'B', '', ['mixer']))!.field, 'kind');
  assert.equal(matchModule(['s'], drum), null);
});

test('a kind is found before a mere mention of the same word in a description', () => {
  assert.equal(matchModule(['filter'], module(['A'], 'B', 'Low-pass filter', ['filter']))!.field, 'kind');
  assert.equal(matchModule(['filter'], module(['A'], 'B', 'Low-pass filter'))!.field, 'description');
  assert.equal(matchModule(['drum'], module(['A'], 'B', '', ['filter'])), null);
});

test('a word is found in the name, else the maker, else the description', () => {
  assert.equal(matchModule(['rip'], ripples)!.field, 'name');
  assert.equal(matchModule(['mutable'], ripples)!.field, 'maker');
  assert.equal(matchModule(['liquid'], ripples)!.field, 'description');
  assert.equal(matchModule(['reverb'], ripples), null);
});

test('in descriptions only the beginning of a word counts', () => {
  assert.equal(matchModule(['fil'], module(['A'], 'B', 'Saves a profile')), null);
  assert.equal(matchModule(['fil'], module(['A'], 'B', 'Low-pass (filter)'))!.field, 'description');
  assert.equal(matchModule(['pass'], module(['A'], 'B', 'Low-pass'))!.field, 'description');
  // Names keep being found anywhere.
  assert.equal(matchModule(['ppl'], ripples)!.field, 'name');
});

test('several words may be found in different fields, and the weakest one decides', () => {
  assert.equal(matchModule(['mutable', 'filter'], ripples)!.field, 'description');
  assert.equal(matchModule(['mutable', 'ripples'], ripples)!.field, 'maker');
  assert.equal(matchModule(['mutable', 'reverb'], ripples), null);
});

test('the start of a name comes before the start of a word, and that before the middle of one', () => {
  const rank = (name: string) => matchModule(['do'], module([name], 'Maker'))!.rank;
  assert.deepEqual(['Doors', 'Quad Door', 'Outdoor'].map(rank), [0, 1, 2]);
});

test('a note about how an entry was imported is not a description', () => {
  assert.equal(
    matchModule(
      ['image'],
      module(
        ['C-012'],
        'Ladik',
        'Planned reference, conditionally visually registered to the maker image, not measured CAD.',
      ),
    ),
    null,
  );
  assert.equal(matchModule(['shift'], module(['A'], 'B', 'Analog shift register and noise'))!.field, 'description');
});

test('what is found in a description is shown with the words around it', () => {
  const long = module(
    ['SM'],
    'B',
    'A complete synthesizer voice with two oscillators, a multimode filter and two envelopes',
  );
  assert.equal(matchModule(['filter'], long)!.excerpt, '…a multimode filter and two envelopes');
  assert.equal(matchModule(['liquid'], ripples)!.excerpt, 'Liquid filter');
  assert.equal(matchModule(['rip'], ripples)!.excerpt, null);
});

test('an abbreviation in a description is also found by what it stands for', () => {
  const vcf = module(['A-106-5'], 'Doepfer', '12dB multimode VCF');
  assert.equal(matchModule(['filter'], vcf)!.excerpt, '…multimode VCF');
  assert.equal(matchModule(['fil'], vcf)!.field, 'description');
  assert.equal(matchModule(['oscillator'], module(['TZ'], 'W', 'Thru-zero VCO'))!.field, 'description');
  assert.equal(matchModule(['lter'], vcf), null);
});
