import { memo, useEffect, useRef, type ReactNode } from 'react';
import { ErrorBoundary } from './ErrorBoundary';
import { IconButton } from '../design';

/** Stays as it was last shown while it can't be seen, so that a closed sheet costs nothing when what is around it changes. */
const Kept = memo(
  ({ children }: { open: boolean; children: ReactNode }) => children,
  (_, next) => !next.open,
);

/**
 * A large sheet over the rack. It leaves the top bar and its messages in reach, and keeps its content when closed, so
 * that drafts inside survive.
 */
export function WorkspaceOverlay({
  title,
  open,
  actions,
  onBack,
  onClose,
  children,
}: {
  title: string;
  open: boolean;
  actions?: ReactNode;
  onBack?(): void;
  onClose(): void;
  children: ReactNode;
}) {
  const sheet = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const before = document.activeElement;
    sheet.current?.focus();
    return () => {
      // Something else, such as Find, may have taken the keyboard already.
      const free = document.activeElement === document.body || sheet.current?.contains(document.activeElement);
      if (free && before instanceof HTMLElement && before.isConnected) before.focus();
    };
  }, [open]);
  return (
    <div
      className="workspace-overlay"
      hidden={!open}
      onPointerDown={event => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div
        className="workspace-sheet quiet k-form"
        ref={sheet}
        role="dialog"
        aria-label={title}
        tabIndex={-1}
        onKeyDown={event => {
          if (event.key === 'Escape') {
            event.stopPropagation();
            if (onBack) onBack();
            else onClose();
          }
        }}
      >
        <header>
          {onBack && <IconButton icon="back" label="Back to the library" onClick={onBack} />}
          <h2>{title}</h2>
          {actions}
          <IconButton icon="close" label="Close" keys={['Esc']} side="left" onClick={onClose} />
        </header>
        <div className="workspace-sheet-body">
          <Kept open={open}>
            <ErrorBoundary>{children}</ErrorBoundary>
          </Kept>
        </div>
      </div>
    </div>
  );
}
