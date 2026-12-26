import { Mark, Wordmark } from './logo';
import './brand.css';

/** Who this is. It stands still: nothing happens when it is pointed at or clicked. */
export function Logo() {
  return (
    <span className="k-logo" role="img" aria-label="Stellwerk">
      <Mark />
      <Wordmark />
    </span>
  );
}
