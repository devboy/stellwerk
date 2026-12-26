import type { PointerEvent } from 'react';

/** The handle by which something selected is picked up: with a click, or by dragging it away. */
export function Grip({
  label,
  onTake,
  onCarry,
}: {
  label: string;
  onTake(): void;
  /** The press goes on over the picture, which then follows this pointer. False if it was not meant to take anything. */
  onCarry(pointerId: number, at: { x: number; y: number }, time: number): boolean;
}) {
  const take = (event: PointerEvent) => {
    if (event.button !== 0) return;
    event.preventDefault();
    event.stopPropagation();
    if (onCarry(event.pointerId, { x: event.clientX, y: event.clientY }, event.timeStamp)) onTake();
  };
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      data-key="G"
      onPointerDown={take}
      onClick={event => {
        if (event.detail === 0) onTake();
      }}
    >
      <svg viewBox="0 0 16 10" width="22" height="14" aria-hidden="true">
        {[3, 8, 13].flatMap(x => [2.5, 7.5].map(y => <circle key={`${x}${y}`} cx={x} cy={y} r="1.3" />))}
      </svg>
    </button>
  );
}
