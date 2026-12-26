import { endsCarrying, jackToDropOn, letGo, meaningOfPress } from '../rackGesture.ts';
import type { PointerSample, PressSurface } from '../pressMachine.ts';
import type { PressClicks } from './clicks.ts';
import { drawBox, followDrag } from './drag.ts';
import type { Carried, PressHolder, Pressed } from './holder.ts';

/** The end of a press from a grip: a click leaves the thing in the hand, a drag puts it where it is let go. */
export function endCarry(
  surface: PressSurface,
  holder: PressHolder,
  clicks: PressClicks,
  { press }: Carried,
  at: PointerSample,
): void {
  if (!press.move(at)) {
    holder.end();
    return;
  }
  surface.arrive?.(at);
  const { target } = surface.aim(at, false);
  holder.end();
  const meant = meaningOfPress({ target, hand: surface.hand() }).click;
  if (endsCarrying(meant, target)) clicks.click(meant, target, at.shiftKey);
}

/** The button comes up again after a press on the view. */
export function endPress(
  surface: PressSurface,
  holder: PressHolder,
  clicks: PressClicks,
  pressed: Pressed,
  at: PointerSample,
): void {
  if (pressed.press.isClick(at, at.time)) {
    holder.end();
    clicks.clicked(pressed, at);
    return;
  }
  followDrag(surface, pressed, at, holder.changed);
  if (pressed.phase === 'box') drawBox(surface, pressed, at, true);
  if (pressed.phase === 'turn') pressed.turn!.end();
  const onto = pressed.phase === 'pull' ? surface.aim(at, false).target : null;
  holder.end();
  if (!onto) return;
  const away = pressed.press.pulledAway(at),
    jack = jackToDropOn(onto, away);
  if (jack) surface.pushIn?.(jack);
  letGo(surface.handlers(), pressed.target, onto, away);
}
