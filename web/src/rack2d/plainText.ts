/** Breaks a text between words into lines that fit. A single word that is too long keeps a line of its own. */
export function wrapWords(text: string, width: number, widthOf: (text: string) => number): string[] {
  const lines: string[] = [];
  for (const word of text.split(/\s+/).filter(Boolean)) {
    const extended = lines.length ? `${lines.at(-1)} ${word}` : word;
    if (lines.length && widthOf(extended) <= width) lines[lines.length - 1] = extended;
    else lines.push(word);
  }
  return lines;
}
