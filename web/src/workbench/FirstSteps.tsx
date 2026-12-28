import { Keys } from '../design';
import type { View } from './api';
import { lookWords, zoomWords } from './gestures';
import { keyNames } from './keys';
import type { Deed, Lesson } from './lessons';

type Props = {
  lesson: Lesson;
  /** The view the words are about. */ view: View;
  did(deed: Deed): void;
  /** The system asks for less motion and the animations are on: the calmer way is offered, this once. */
  calmer: (() => void) | null;
  turnSoundOn(): void;
};

/** The one quiet line at the action bar that shows a newcomer around. */
export function FirstSteps({ lesson, view, did, calmer, turnSoundOn }: Props) {
  return (
    <span className="first-steps" data-testid="first-steps" data-lesson={lesson}>
      <span className="first-steps__words">
        {lesson === 'look' ? (
          lookWords(view, keyNames('mod')[0]!)
        ) : lesson === 'cable' ? (
          <>
            Take a cable from the holder, or press <Keys names={['C']} />
          </>
        ) : lesson === 'zoom' ? (
          zoomWords(keyNames('mod')[0]!)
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
