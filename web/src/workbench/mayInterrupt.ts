import type { Hand } from './api';

export type Interaction = {
  hand: Hand['kind'];
  /** The pointer is down on the rack: something may be on its way. */
  pressing: boolean;
  /** Other help is up already. */
  helping: boolean;
};

/** Whether something nobody asked for may show now: with empty hands, and one help at a time. Errors don't ask. */
export const mayInterrupt = ({ hand, pressing, helping }: Interaction): boolean =>
  hand === 'empty' && !pressing && !helping;
