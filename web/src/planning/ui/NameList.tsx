import { useState } from 'react';

const SHOWN = 5;

/** Names in a line. A long list shows its first few until the rest is asked for. */
export function NameList({ names }: { names: readonly string[] }) {
  const [all, setAll] = useState(false),
    rest = all ? 0 : names.length - SHOWN;
  if (rest <= 0) return <>{names.join(', ')}</>;
  return (
    <>
      {names.slice(0, SHOWN).join(', ')}{' '}
      <button type="button" className="planning-more" onClick={() => setAll(true)}>
        and {rest} more
      </button>
    </>
  );
}
