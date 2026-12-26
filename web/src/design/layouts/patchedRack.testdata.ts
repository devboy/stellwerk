/** The patched modules of a real rack, with the jacks their cables are in, in millimetres from the top left corner. */
export const PATCHED: {
  modules: Record<string, { hp: number; height: number }>;
  cables: readonly { from: Jack; to: Jack }[];
} = {
  modules: {
    'C-012': { hp: 4, height: 128.5 },
    'External stereo monitor': { hp: 8, height: 80 },
    'Lapsus Os (Black)': { hp: 10, height: 128.5 },
    Metropolix: { hp: 34, height: 128.5 },
    'Metropolix - Black Panel': { hp: 34, height: 128.5 },
    Nerdseq: { hp: 32, height: 128.5 },
    'Perkons Voice': { hp: 14, height: 128.5 },
    'Quad VCA': { hp: 12, height: 128.5 },
    Quadrax: { hp: 14, height: 128.5 },
    Steppy: { hp: 8, height: 128.5 },
    'System 173': { hp: 16, height: 128.5 },
    'The GodFather': { hp: 60, height: 128.5 },
  },
  cables: [
    { from: { module: 'Nerdseq', x: 124.7, y: 15.1 }, to: { module: 'Perkons Voice', x: 22.7, y: 96.2 } },
    { from: { module: 'Nerdseq', x: 154.5, y: 15.1 }, to: { module: 'Quadrax', x: 6.5, y: 100.1 } },
    { from: { module: 'Nerdseq', x: 139.6, y: 15.1 }, to: { module: 'System 173', x: 10.1, y: 14 } },
    { from: { module: 'Steppy', x: 20.2, y: 14.9 }, to: { module: 'System 173', x: 10.1, y: 24.8 } },
    { from: { module: 'System 173', x: 30.4, y: 14 }, to: { module: 'System 173', x: 10.1, y: 59.8 } },
    { from: { module: 'System 173', x: 30.4, y: 59.8 }, to: { module: 'Perkons Voice', x: 10.9, y: 96.7 } },
    { from: { module: 'System 173', x: 50.8, y: 59.8 }, to: { module: 'Quadrax', x: 29.5, y: 100.1 } },
    { from: { module: 'Quadrax', x: 29.4, y: 113.1 }, to: { module: 'Lapsus Os (Black)', x: 6.5, y: 92.1 } },
    { from: { module: 'Lapsus Os (Black)', x: 6.6, y: 102.8 }, to: { module: 'Quad VCA', x: 6.7, y: 21.8 } },
    { from: { module: 'Lapsus Os (Black)', x: 6.7, y: 113.4 }, to: { module: 'C-012', x: 9.6, y: 16.8 } },
    { from: { module: 'C-012', x: 10.3, y: 58.3 }, to: { module: 'Perkons Voice', x: 45.6, y: 108.3 } },
    { from: { module: 'Perkons Voice', x: 57.7, y: 108.1 }, to: { module: 'Quad VCA', x: 9.2, y: 100.4 } },
    { from: { module: 'Quad VCA', x: 9.2, y: 113.3 }, to: { module: 'The GodFather', x: 280.4, y: 28.3 } },
    { from: { module: 'Nerdseq', x: 139.8, y: 113.2 }, to: { module: 'Steppy', x: 7, y: 15.2 } },
    { from: { module: 'Nerdseq', x: 154.6, y: 113.3 }, to: { module: 'Steppy', x: 7, y: 32.1 } },
    { from: { module: 'The GodFather', x: 293.8, y: 28.1 }, to: { module: 'External stereo monitor', x: 10, y: 48 } },
    { from: { module: 'The GodFather', x: 293.8, y: 41.7 }, to: { module: 'External stereo monitor', x: 30, y: 48 } },
    { from: { module: 'Metropolix', x: 33.2, y: 15.2 }, to: { module: 'Metropolix - Black Panel', x: 7.5, y: 32.2 } },
    {
      from: { module: 'Metropolix - Black Panel', x: 20.1, y: 15.1 },
      to: { module: 'Metropolix - Black Panel', x: 7.5, y: 32.2 },
    },
  ],
};
export type Jack = { module: string; x: number; y: number };
