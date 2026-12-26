/** A description up to this length says what a module is. Longer ones are background, and stay in the library. */
const WORDS = 35;

const brief = new Map<string, boolean>();

export function summaryOf({ description }: { description?: string }): string | undefined {
  if (!description) return undefined;
  let short = brief.get(description);
  if (short === undefined) brief.set(description, (short = description.split(/\s+/).length <= WORDS));
  return short ? description : undefined;
}
