import { roomFor } from './stillRoom';

/**
 * A line of status that never moves what is under it, for words that change while something there is pointed at. It is
 * as high as the longest of `every`, all of which lie unseen beneath the one that is said.
 */
export function StillLine({
  as: Line = 'p',
  className = '',
  now,
  every = [],
}: {
  as?: 'p' | 'small';
  className?: string;
  now: string;
  every?: readonly string[];
}) {
  return (
    <Line className={`k-still ${className}`}>
      {roomFor(now, every).map(words => (
        <span key={words} aria-hidden={words !== now || undefined}>
          {words}
        </span>
      ))}
    </Line>
  );
}
