/** What a share page may say about the desk a rack stands on. Like `publicPatch`, it fills every field by hand. */
import type { LentTable } from '../../rack3d/lentScene.ts';

export type PublicDesk = {
  gear: { maker: string; model: string; count: number }[];
  /** The cables between things. */
  cables: { from: string; to: string; joint: '→' | '–'; color: string; tags: string[] }[];
};

const DEFAULT_COLOR = '#e3a85c';

export function publicDesk(table: LentTable | null): PublicDesk | null {
  if (!table) return null;
  const gear = new Map<string, PublicDesk['gear'][number]>();
  for (const { device } of table.things) {
    if (!device) continue;
    const key = `${device.maker} ${device.model}`;
    gear.set(key, { maker: device.maker, model: device.model, count: (gear.get(key)?.count ?? 0) + 1 });
  }
  return {
    gear: [...gear.values()],
    cables: table.cables.map(({ names: [from, to], joint, color, tags }) => ({
      from,
      to,
      joint,
      color: /^#[0-9a-f]{6}$/i.test(color ?? '') ? color! : DEFAULT_COLOR,
      tags: [...tags],
    })),
  };
}
