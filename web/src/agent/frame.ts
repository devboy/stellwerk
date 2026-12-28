/** Whether the page is shown inside another one, which could lead someone to let an agent in unawares. */
export const isFramed = ({ top, self }: { top: unknown; self: unknown }) => top !== self;
