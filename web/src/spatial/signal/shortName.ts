const LONG_NAME = 24,
  SHORT_NAME = 18;

/** The first words of a long name are enough under the module itself. */
export function shortName(name: string): string {
  if (name.length <= LONG_NAME) return name;
  const words = name.split(' ');
  while (words.length > 1 && words.join(' ').length > SHORT_NAME) words.pop();
  return words.join(' ');
}
