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
    [edits] = useState(() => createStudioEdits(store.racks));
  const [size] = useInterfaceSize();
  useLayoutEffect(() => followWindow(size), [size]);
  useLayoutEffect(() => {
    if (error && !project) endStartScreen();
  }, [error, project]);
  if (project)
    return (
      <ErrorBoundary wholeApp>
        <EditsProvider value={edits}>
          <Room store={store} />
        </EditsProvider>
      </ErrorBoundary>
    );
  // Until the project is there the start screen is all there is to see.
  return error ? (
    <main className="opening k-ui">
      <h1>Stellwerk</h1>
      <p role="alert">{error}</p>
      <Button onClick={() => void load()}>Try again</Button>
    </main>
  ) : null;
}
