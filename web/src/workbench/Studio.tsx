import { useLayoutEffect, useState } from 'react';
import { Button, followWindow } from '../design';
import { endStartScreen } from '../startScreen';
import { ErrorBoundary } from '../views/ErrorBoundary';
import { useInterfaceSize } from './useDisplay';
import { Room } from './Room';
import { createStudioEdits, EditsProvider } from './studioEdits';
import { useProject } from '../client/useProject';

export function Studio() {
  const store = useProject(),
    { project, error, load } = store,
    /** A desk is in view with a rack that has been read, or by itself. */
    there = !!project || (store.inView.rack === null && !!store.desk),
    [edits] = useState(() => createStudioEdits(store.racks));
  const [size] = useInterfaceSize();
  useLayoutEffect(() => followWindow(size), [size]);
  useLayoutEffect(() => {
    if (error && !there) endStartScreen();
  }, [error, there]);
  if (there)
    return (
      <ErrorBoundary wholeApp>
        <EditsProvider value={edits}>
          <Room store={store} />
        </EditsProvider>
      </ErrorBoundary>
    );
  // Until the desk is there the start screen is all there is to see.
  return error ? (
    <main className="opening k-ui">
      <h1>Stellwerk</h1>
      <p role="alert">{error}</p>
      <Button onClick={() => void load()}>Try again</Button>
    </main>
  ) : null;
}
