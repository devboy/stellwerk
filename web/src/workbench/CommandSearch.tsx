import { NOTHING_PATCHED } from '../model/patched';
import { Search, type Result } from '../design';
import type { Endpoint } from '../generated/contracts';
import { makesSense } from '../model/cableInHand';
import { findItems } from '../model/findItems';
import { createNames } from '../model/names';
import { getSceneModules } from '../model/projectIndex';
import { NOTHING, oneModule } from '../model/selection';
import { jackStack } from '../model/stacks';
import type { Action, Workbench } from './api';
import { keyNames } from './keys';
import { LOOSE, matchRank } from '../model/searchTerms';
import { searchPlace } from '../views/searchPlace';

type Found = Result & {
  pick(): void;
  rank: number;
  /** The module it is about, which then stands in the light. */ module?: string;
};
const MOST = 60,
  MOST_JACKS = 12;

/** One search for everything: what can be done, modules, jacks, tags and cables. With a cable in hand, picking a jack plugs it in. */
export function CommandSearch({ workbench, actions }: { workbench: Workbench; actions: readonly Action[] }) {
  const { hand, openSheet, select, camera, plugIn, light, tags, tagFilter } = workbench,
    project = workbench.rack?.project ?? NOTHING_PATCHED,
    holding = hand.kind === 'cable';
  const show = (instanceId: string) => camera({ to: 'modules', instanceIds: [instanceId] });
  const goToJack = (jack: Endpoint) => {
    select(oneModule(jack.instanceId), { instanceId: jack.instanceId, kind: 'port', id: jack.portId });
    show(jack.instanceId);
    if (holding) plugIn(jack);
  };

  const find = (query: string): Found[] => {
    const words = query.toLocaleLowerCase().split(/\s+/).filter(Boolean),
      names = createNames(project),
      found: Found[] = [];
    const rank = (title: string, more = '') => {
      const at = words.length ? matchRank(words, title) : 0;
      return at < LOOSE
        ? at
        : words.every(word => `${title} ${more}`.toLocaleLowerCase().includes(word))
          ? LOOSE
          : null;
    };
    for (const { id, title, words: more, group, keys, when, run } of actions) {
      const at = when && !when() ? null : rank(title, `${more ?? ''} ${group}`);
      if (at !== null && id !== 'search' && id !== 'back' && !id.startsWith('go.'))
        found.push({
          key: id,
          title,
          group: 'Do',
          keys: keys?.[0] ? keyNames(keys[0]) : undefined,
          rank: at,
          pick: run,
        });
    }
    if (words.length) {
      let jacks = 0;
      for (const { instance, definition } of getSceneModules(project))
        for (const port of definition.ports) {
          const jack = { instanceId: instance.id, portId: port.id },
            title = names.place(jack),
            at = rank(title, definition.manufacturer);
          if (at === null || at >= LOOSE || (jacks >= MOST_JACKS && !holding)) continue;
          jacks += 1;
          const count = jackStack(project, jack).length;
          found.push({
            key: `${instance.id}|${port.id}`,
            title,
            group: holding ? 'Plug in at' : 'Jacks',
            icon: 'jack',
            detail: count ? `${count} cable${count === 1 ? '' : 's'}` : undefined,
            fact: { in: 'In', out: 'Out', both: '', unknown: '' }[port.direction],
            rank: at + (hand.kind === 'cable' && !makesSense(project, hand.cable, jack) ? 0.5 : 0),
            module: instance.id,
            pick: () => goToJack(jack),
          });
        }
      for (const { key, group, title, detail, selection, tagId } of findItems(tags.project, query)) {
        const at = rank(title, query) ?? LOOSE;
        found.push({
          key,
          group,
          title,
          detail: detail || undefined,
          icon: group === 'Modules' ? 'module' : 'cable',
          rank: at,
          module: selection?.kind === 'modules' ? selection.primary : undefined,
          pick: () => {
            if (!selection) {
              select(NOTHING);
              tagFilter.show(tagId);
              return;
            }
            select(selection);
            const cable =
              selection.kind === 'cables' && project.patch.connections.find(({ id }) => id === selection.ids[0]);
            if (selection.kind === 'modules') show(selection.primary);
            else if (cable) camera({ to: 'modules', instanceIds: [cable.from.instanceId, cable.to.instanceId] });
          },
        });
      }
    }
    // What only fits by its description counts while nothing fits by name. Commands have other words on purpose.
    const named = found.some(({ rank: at, group }) => at < LOOSE && group !== 'Do'),
      kept = found.filter(({ rank: at, group }) => !named || at < LOOSE || group === 'Do');
    // Groups stay together; the one with the best match comes first.
    const best = new Map<string, number>();
    for (const { group, rank: at } of kept) best.set(group!, Math.min(best.get(group!) ?? 9, at));
    const order = holding
      ? ['Plug in at', 'Do', 'Modules', 'Tags', 'Cables']
      : ['Modules', 'Do', 'Jacks', 'Tags', 'Cables'];
    return kept
      .sort(
        (a, b) =>
          best.get(a.group!)! - best.get(b.group!)! ||
          order.indexOf(a.group!) - order.indexOf(b.group!) ||
          a.rank - b.rank,
      )
      .slice(0, MOST);
  };
  return (
    <div
      className="search-place"
      style={searchPlace}
      data-testid="command-search"
      onPointerDown={event => {
        if (event.target === event.currentTarget) openSheet(null);
      }}
    >
      <Search
        label="Search"
        placeholder={holding ? 'Jack to plug into' : workbench.rack ? 'Module, jack, command' : 'Gear, command'}
        find={find}
        onClose={() => openSheet(null)}
        onFound={(items, chosen) =>
          light({
            look: 'search',
            instanceIds: items[chosen]?.module ? [items[chosen]!.module!] : [],
            chosen: items[chosen]?.module,
          })
        }
        onPick={({ pick }) => {
          openSheet(null);
          pick();
        }}
      />
    </div>
  );
}
