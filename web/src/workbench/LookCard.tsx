import { useState } from 'react';
import { Button, Logo } from '../design';
import type { Feature } from './api';
import { SHORT, useMedia } from './useMedia';

/** What a phone is told: the picture is there to be looked at, the work needs a computer. */
export function LookCard({ rack, onRead }: { rack: Feature['title']; onRead(): void }) {
  const [read, setRead] = useState(false),
    short = useMedia(SHORT);
  if (read) return null;
  // A rack that has something to say for itself is framed clear of the card, which stands below it or beside it.
  const covers = rack?.about ? (short ? 'left' : 'bottom') : undefined;
  return (
    <aside className="look-card k-solid k-ui" aria-label="About this device" data-covers={covers}>
      <Logo />
      {rack?.about && (
        <div>
          <h2 className="k-heading">{rack.text}</h2>
          <p className="k-small">{rack.about}</p>
        </div>
      )}
      <p>
        Stellwerk is made for a computer with a mouse and keyboard. Here you can look around; to plan and patch, open it
        on a computer.
      </p>
      <Button
        look="main"
        onClick={() => {
          setRead(true);
          onRead();
        }}
      >
        Look around
      </Button>
    </aside>
  );
}
