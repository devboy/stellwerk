import { useState, type Dispatch, type SetStateAction } from 'react';
import { Button } from '../design';
import type { Control, Definition, Project } from '../generated/contracts';
import { controlDisplayLabel, removalImpact } from '../model/libraryDraft';
import { FormSection } from '../views/ui/FormSection';
import { AddAnchor } from './AddAnchor';
import { AnchorFields } from './AnchorFields';
import {
  anchorsOf,
  patchAnchor,
  physicalSites,
  unresolvedBindings,
  type AnchorKind,
  type AnchorSelection,
} from './anchors';
import type { CatalogDraft } from './draftMerge';
import { inUse } from './inUse';
import { PanelDiagram } from './PanelDiagram';
import type { PanelImage } from './usePanelImage';

type Props = {
  definition: Definition;
  project: Project | undefined;
  draft: CatalogDraft;
  setDraft: Dispatch<SetStateAction<CatalogDraft>>;
  image: PanelImage;
  onMessage(message: string): void;
  locked: boolean;
};

const GROUPS: readonly (readonly [AnchorKind, string])[] = [
  ['port', 'Jacks'],
  ['control', 'Controls'],
];

/** The jacks and controls of the module: chosen by name, then edited, added, removed and placed on the panel. */
export function AnchorSection({ definition, project, draft, setDraft, image, onMessage, locked }: Props) {
  const [selection, setSelection] = useState<AnchorSelection | null>(null);
  const unresolved = unresolvedBindings(draft.controls);
  const selected = selection ? anchorsOf(draft, selection.kind).find(anchor => anchor.id === selection.id) : undefined;
  const name = (kind: AnchorKind, anchor: { label: string }) =>
    kind === 'control' ? controlDisplayLabel(draft.controls, anchor as Control) : anchor.label;
  const select = (next: AnchorSelection | null) => {
    setSelection(next);
    onMessage('');
  };
  const remove = () => {
    if (!selection || !selected) return;
    const { kind, id } = selection;
    const affected = project ? removalImpact(project, definition.id, kind, id, draft.controls) : [];
    if (affected.length) {
      onMessage(
        `${name(kind, selected)} is in use (${inUse(affected)}). Take that out first, or duplicate the module and change the copy.`,
      );
      return;
    }
    if (!window.confirm(`Remove “${name(kind, selected)}”?`)) return;
    if (kind === 'port') setDraft({ ...draft, ports: draft.ports.filter(anchor => anchor.id !== id) });
    else setDraft({ ...draft, controls: draft.controls.filter(anchor => anchor.id !== id) });
    setSelection(null);
  };
  return (
    <FormSection title="Jacks and controls" hint="Choose one to change it. Click the panel to put it where it sits.">
      {unresolved.length > 0 && (
        <p className="library-blocker" role="alert">
          {unresolved.map(control => controlDisplayLabel(draft.controls, control)).join(', ')}: the control this shares
          its spot with is missing.
        </p>
      )}
      {image.move.choice === 'keep' && image.outside.length > 0 && (
        <p className="library-blocker" role="alert">
          Outside the picture’s place on the panel: {image.outside.map(anchor => anchor.label).join(', ')}. Move them
          onto it before using the picture.
        </p>
      )}
      <div className="catalog-workbench">
        <div className="catalog-anchors">
          {GROUPS.map(([kind, title]) => (
            <div className="catalog-anchor-group" key={kind} role="group" aria-label={title}>
              <h4>{title}</h4>
              {anchorsOf(draft, kind).map(anchor => (
                <button
                  key={anchor.id}
                  type="button"
                  className="catalog-anchor"
                  aria-pressed={selection?.kind === kind && selection.id === anchor.id}
                  disabled={locked}
                  onClick={() => select({ kind, id: anchor.id })}
                >
                  {name(kind, anchor)}
                </button>
              ))}
            </div>
          ))}
          {selection && selected && (
            <div className="catalog-anchor-edit">
              <AnchorFields
                key={`${selection.kind}:${selection.id}`}
                kind={selection.kind}
                item={selected}
                site={selection.kind === 'control' ? (physicalSites(draft.controls).get(selection.id) ?? null) : null}
                locked={locked}
                onPatch={changed => setDraft(current => patchAnchor(current, selection, changed))}
                onReshape={reshape =>
                  setDraft(current => ({
                    ...current,
                    controls: current.controls.map(control =>
                      control.id === selection.id ? reshape(control) : control,
                    ),
                  }))
                }
              />
              <Button look="remove" disabled={locked} onClick={remove}>
                Remove {name(selection.kind, selected)}…
              </Button>
            </div>
          )}
          <AddAnchor
            draft={draft}
            locked={locked}
            onMessage={onMessage}
            onAdd={(kind, anchor) => {
              setDraft(current =>
                kind === 'port'
                  ? {
                      ...current,
                      ports: [
                        ...current.ports,
                        { ...anchor, xMm: 0, yMm: 0, direction: 'unknown', physicalType: 'jack' },
                      ],
                    }
                  : { ...current, controls: [...current.controls, { ...anchor, xMm: 0, yMm: 0, kind: 'knob' }] },
              );
              select({ kind, id: anchor.id });
            }}
          />
        </div>
        <PanelDiagram
          draft={draft}
          image={image}
          selection={selection}
          selected={selected}
          onMessage={onMessage}
          locked={locked}
          onMove={(xMm, yMm) => {
            if (selection) setDraft(current => patchAnchor(current, selection, { xMm, yMm }));
          }}
        />
      </div>
    </FormSection>
  );
}
