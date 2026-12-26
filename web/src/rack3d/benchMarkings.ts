import type { Definition } from '../generated/contracts';

export type BenchMarking = {
  text: string;
  xMm: number;
  yMm: number;
  sizeMm: number;
  color: string;
  align?: CanvasTextAlign;
};
export type BenchMarkingStyle = {
  accent: string[];
  markings: BenchMarking[];
  rules: { x1: number; y1: number; x2: number; y2: number; color: string }[];
};

/** Source-backed schematic labels; all coordinates are approximate and non-interactive. */
export function getBenchMarkingStyle(definition: Definition): BenchMarkingStyle | undefined {
  if (definition.id === 'intellijel/quad-vca') {
    const accents = ['#C26C43', '#588985', '#B55D51', '#6D7C9A'];
    const markings: BenchMarking[] = [];
    const rules: BenchMarkingStyle['rules'] = [];
    for (let channel = 0; channel < 4; channel++) {
      const y = 21.8 + channel * 22.05;
      const accent = accents[channel];
      rules.push({ x1: 3.8, y1: 18 + channel * 22.05, x2: 57.2, y2: 18 + channel * 22.05, color: accent });
      markings.push(
        { text: `VCA ${channel + 1}`, xMm: 4.1, yMm: 16.4 + channel * 22.05, sizeMm: 1.7, color: '#252A2C' },
        { text: 'CV', xMm: 9.8, yMm: y - 6.7, sizeMm: 1.15, color: '#687174', align: 'center' },
        { text: 'CV AMT', xMm: 20, yMm: y - 3.1, sizeMm: 1.1, color: '#687174', align: 'center' },
        { text: 'BOOST', xMm: 33.2, yMm: y - 3.1, sizeMm: 1.1, color: '#687174', align: 'center' },
        { text: 'LIN / EXP', xMm: 33.2, yMm: y + 5.2, sizeMm: 1.05, color: '#687174', align: 'center' },
        { text: 'LEVEL', xMm: 50.5, yMm: y - 6.5, sizeMm: 1.15, color: '#252A2C', align: 'center' },
      );
    }
    markings.push(
      { text: 'SIGNAL INPUTS', xMm: 4, yMm: 98.3, sizeMm: 1.35, color: '#687174' },
      { text: 'CASCADED OUTPUTS', xMm: 4, yMm: 111.3, sizeMm: 1.35, color: '#687174' },
    );
    rules.push(
      { x1: 3.8, y1: 96.2, x2: 57.2, y2: 96.2, color: '#687174' },
      { x1: 3.8, y1: 109.2, x2: 57.2, y2: 109.2, color: '#687174' },
    );
    return { accent: accents, markings, rules };
  }
  if (definition.id === 'ladik/c-012') {
    const accents = ['#B85F43', '#5B7E87'];
    const markings: BenchMarking[] = [];
    const rules: BenchMarkingStyle['rules'] = [];
    for (let channel = 0; channel < 2; channel++) {
      const top = 8 + channel * 51.4,
        center = 17 + channel * 51.4;
      markings.push(
        {
          text: channel === 0 ? 'A' : 'B',
          xMm: 16.8,
          yMm: top + 5,
          sizeMm: 1.35,
          color: accents[channel],
          align: 'right',
        },
        { text: 'IN', xMm: 10.1, yMm: center - 4.2, sizeMm: 1.15, color: '#687174', align: 'center' },
        { text: 'TIME', xMm: 10.1, yMm: center + 6.2, sizeMm: 1.15, color: '#687174', align: 'center' },
        { text: 'UP  BOTH  DOWN', xMm: 10.1, yMm: center + 27.2, sizeMm: 1.02, color: '#687174', align: 'center' },
        { text: 'OUT', xMm: 14, yMm: center + 40.5, sizeMm: 1.05, color: '#687174' },
      );
      rules.push(
        { x1: 3.2, y1: top + 6, x2: 17.1, y2: top + 6, color: accents[channel] },
        { x1: 3.2, y1: top + 6, x2: 3.2, y2: top + 44, color: accents[channel] },
      );
    }
    markings.push({ text: 'PRECISION DUAL LAG', xMm: 10.16, yMm: 124, sizeMm: 1.5, color: '#252A2C', align: 'center' });
    return { accent: accents, markings, rules };
  }
  return undefined;
}
