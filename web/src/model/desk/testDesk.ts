/** A desk for tests, as far as its cables and tags go. */
import type { DeskOp, DeskTag } from '../../generated/contracts.ts';
import type { TaggedDesk } from './cableTags.ts';

/** The desk after these operations, as the core makes them. */
export function deskAfter(desk: TaggedDesk, ops: readonly DeskOp[]): Required<TaggedDesk> {
  let cables = desk.cables.map(({ id, tags = [] }) => ({ id, tags: [...tags] })),
    tags: DeskTag[] = [...(desk.tags ?? [])];
  for (const { tag: put, dropTag, connect, disconnect } of ops) {
    if (disconnect) cables = cables.filter(({ id }) => id !== disconnect.cable);
    if (connect) cables = [...cables, { id: connect.cable.id, tags: [...(connect.cable.tags ?? [])] }];
    const id = put?.tag.id ?? dropTag?.tag;
    if (id === undefined) continue;
    for (const item of cables) {
      item.tags = item.tags.filter(tag => tag !== id);
      if (put?.tag.connectionIds.includes(item.id)) item.tags.push(id);
    }
    const { connectionIds: _, ...said } = put?.tag ?? { connectionIds: [], id, label: '', annotation: '', color: '' };
    const at = tags.findIndex(tag => tag.id === id);
    if (dropTag) tags = tags.filter(tag => tag.id !== id);
    else tags = at < 0 ? [...tags, said] : tags.with(at, said);
  }
  return { cables, tags };
}
