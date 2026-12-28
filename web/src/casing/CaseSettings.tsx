import type { Case } from '../generated/contracts';
import type { RackInView } from '../workbench/api';
import { makersWord, type MakersWord } from '../model/caseChange';
import { counted } from '../model/counted';
import { FormSection } from '../views/ui/FormSection';
import { WorkspaceOverlay } from '../views/WorkspaceOverlay';
import { CaseForm } from './CaseForm';

const size = ({ widthMm, heightMm, depthMm }: { widthMm: number; heightMm: number; depthMm: number }) =>
  `${widthMm} × ${heightMm} × ${depthMm} mm`;

/** What the maker says about the case, at the size it has. */
function Specification({ manufacturer, finish, build }: MakersWord) {
  return (
    <FormSection title="From the maker" hint={[manufacturer, build?.model].filter(Boolean).join(' ')}>
      <dl className="case-specification">
        {finish && (
          <>
            <dt>Finish</dt>
            <dd>{finish}</dd>
          </>
        )}
        {build && (
          <>
            <dt>Open, W × H × D</dt>
            <dd>{size(build.openMm)}</dd>
            <dt>Closed, W × H × D</dt>
            <dd>{size(build.closedMm)}</dd>
            <dt>Power</dt>
            <dd>
              {build.powerSupplyCount} × {build.powerSupplyLabel}, {counted(build.busBoardCount, 'bus board')}
            </dd>
          </>
        )}
      </dl>
    </FormSection>
  );
}

export function CaseSettings({
  rack: { project },
  warnings,
  open,
  disabled,
  onSave,
  onDirtyChange,
  onResize,
  onClose,
}: {
  rack: RackInView;
  warnings: readonly string[];
  open: boolean;
  disabled: boolean;
  onSave(value: Case): void;
  onDirtyChange(dirty: boolean): void;
  onResize(): void;
  onClose(): void;
}) {
  const word = makersWord(project.case),
    sourceOnly = project.instances.filter(({ status }) => status === 'source-only').length;
  return (
    <WorkspaceOverlay title="Case settings" open={open} onClose={onClose}>
      <div className="form-page">
        {warnings.length > 0 && (
          <div className="case-warnings">
            <strong>Some of the import could not be placed as written</strong>
            <ul>
              {warnings.map(item => (
                <li key={item}>{item}</li>
              ))}
            </ul>
          </div>
        )}
        {sourceOnly > 0 && (
          <div className="case-warnings">
            <strong>Listed, but not in the case</strong>
            <p>
              {sourceOnly === 1 ? '1 entry' : `${sourceOnly} entries`} from a ModularGrid import{' '}
              {sourceOnly === 1 ? 'is' : 'are'} kept with the rack and left out of the case. The notes say more.
            </p>
          </div>
        )}
        <CaseForm
          value={project.case}
          onSave={onSave}
          onDirtyChange={onDirtyChange}
          onResize={onResize}
          disabled={disabled}
        />
        {word && (word.build || word.finish) && <Specification {...word} />}
      </div>
    </WorkspaceOverlay>
  );
}
