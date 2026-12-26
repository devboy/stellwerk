import { Component, type ReactNode } from 'react';
import { endStartScreen } from '../startScreen';

type Props = {
  children: ReactNode;
  /** A failure is forgotten once this changes, because something else is shown then. */
  subject?: string;
  /** Around the whole app there is nothing left to go on with, so it offers to load the page again. */
  wholeApp?: boolean;
};

/** Keeps a failure while drawing one part of the app from taking the rest, and its unsaved drafts, down with it. */
export class ErrorBoundary extends Component<Props, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  // What failed around the whole app says so where the start screen would cover it.
  componentDidCatch() {
    if (this.props.wholeApp) endStartScreen();
  }
  componentDidUpdate(before: Props) {
    if (this.state.failed && before.subject !== this.props.subject) this.setState({ failed: false });
  }
  render() {
    const { children, wholeApp } = this.props;
    if (!this.state.failed) return children;
    return (
      <div className="failed-part k-form" role="alert">
        <p>
          Something went wrong here. {wholeApp ? 'Your saved project is safe.' : 'The rest of the studio still works.'}
        </p>
        <button
          type="button"
          onClick={() => {
            if (wholeApp) window.location.reload();
            else this.setState({ failed: false });
          }}
        >
          {wholeApp ? 'Load the page again' : 'Try again'}
        </button>
      </div>
    );
  }
}
