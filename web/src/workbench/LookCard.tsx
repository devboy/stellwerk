import { useState } from 'react';
import { Button, Logo } from '../design';

/** What a phone is told: the picture is there to be looked at, the work needs a computer. */
export function LookCard() {
  const [read, setRead] = useState(false);
  if (read) return null;
  return (
    <aside className="look-card k-solid k-ui" aria-label="About this device">
      <Logo />
      <p>
        Stellwerk is made for a computer with a mouse and keyboard. Here you can look around; to plan and patch, open it
        on a computer.
      </p>
      <Button look="main" onClick={() => setRead(true)}>
        Look around
      </Button>
    </aside>
  );
}
