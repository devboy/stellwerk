import { ListRow } from '../design';
import { Rows } from '../planning/ui/parts';

export type WelcomeChoice = 'new' | 'import' | 'look';

const CHOICES: readonly { id: WelcomeChoice; title: string; detail: string; icon: 'plus' | 'rack' | 'close' }[] = [
  { id: 'new', title: 'Start your own rack', detail: 'Pick a case and its size.', icon: 'plus' },
  {
    id: 'import',
    title: 'Bring your ModularGrid rack',
    detail: 'Export it there as CSV, choose the file here.',
    icon: 'rack',
  },
  { id: 'look', title: 'Just look around', detail: 'Close this and explore.', icon: 'close' },
];

/** The three ways on from a first visit. The first one has the keyboard. */
export function WelcomeChoices({ onChoose }: { onChoose(choice: WelcomeChoice): void }) {
  return (
    <Rows label="Where to begin">
      {CHOICES.map(({ id, title, detail, icon }) => (
        <ListRow key={id} title={title} detail={detail} icon={icon} onClick={() => onChoose(id)} />
      ))}
    </Rows>
  );
}
