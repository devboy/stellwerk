/** A description up to this length says what a module is. Longer ones are background, and stay in the library. */
const WORDS = 35;

export const summaryOf = ({ description }: { description?: string }): string | undefined =>
  description && description.split(/\s+/).length <= WORDS ? description : undefined;
