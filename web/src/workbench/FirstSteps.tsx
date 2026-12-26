import { Keys } from '../design';
import type { Deed, Lesson } from './lessons';

type Props = {
  lesson: Lesson;
  did(deed: Deed): void;
  /** The system asks for less motion and the animations are on: the calmer way is offered, this once. */
  calmer: (() => void) | null;
  turnSoundOn(): void;
};

/** The one quiet line at the action bar that shows a newcomer around. */
export function FirstSteps({ lesson, did, calmer, turnSoundOn }: Props) {
  return (
    <span className="first-steps" data-testid="first-steps" data-lesson={lesson}>
      <span className="first-steps__words">
        {lesson === 'look' ? (
          'Drag to look around · scroll to come closer · click a module'
        ) : lesson === 'cable' ? (
          <>
            Take a cable from the holder, or press <Keys names={['C']} />
          </>
        ) : lesson === 'sound' ? (
          'Plugs can be heard'
        ) : lesson === 'module' ? (
          <>
            Press <Keys names={['A']} /> to add a module
          </>
        ) : (
          <>
            Press <Keys names={['⇧', 'A']} /> to add gear or a rack
          </>
        )}
      </span>
      {lesson === 'look' && calmer && (
        <button type="button" className="first-steps__offer" onClick={calmer}>
          Less motion
        </button>
      )}
      {lesson === 'sound' && (
        <button
          type="button"
          className="first-steps__offer"
          onClick={() => {
            turnSoundOn();
            did('chose-sound');
          }}
        >
          Turn sound on
        </button>
      )}
      <button
        type="button"
        className="first-steps__close"
        aria-label="Close the first steps"
        title="Close"
        onClick={() => did('closed')}
      >
        ×
      </button>
    </span>
  );
}
