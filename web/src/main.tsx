import { createRoot } from 'react-dom/client';
import { setBackend } from './backend';
import { loadPart } from './release/parts';
import { endStartScreen } from './startScreen';
import { ErrorBoundary } from './views/ErrorBoundary';
import { pinchAsWheel } from './views/pinchAsWheel';
import { Studio } from './workbench/Studio';
import './app.css';

const root = createRoot(document.getElementById('root')!);
pinchAsWheel(window);

async function start() {
  // A build for plain files has no server to ask.
  if (import.meta.env.MODE === 'static') {
    const part = await loadPart(() => import('./backend/browser'));
    if (!part) throw new Error('Stellwerk could not be loaded. Reload the page.');
    setBackend(part.browserBackend(new URL(import.meta.env.BASE_URL, window.location.href)));
  }
  root.render(
    <ErrorBoundary wholeApp>
      <Studio />
    </ErrorBoundary>,
  );
}

start().catch(cause => {
  endStartScreen();
  root.render(
    <main className="opening k-ui">
      <h1>Stellwerk</h1>
      <p role="alert">{cause instanceof Error ? cause.message : String(cause)}</p>
    </main>,
  );
});
