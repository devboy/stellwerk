/** The kit for text and lines that are drawn on a canvas, where styles don't reach. The same as in tokens.css. */
export const FONT = "'Stellwerk Sans', ui-sans-serif, system-ui, sans-serif";
export const INK = {
  strong: '#fbfaf6',
  soft: '#a4a39f',
  faint: '#a4a39f80',
  line: '#3c3d42',
  backing: '#101114eb',
  band: '#17181bf2',
} as const;

/** Runs once the font can be used on a canvas. Nothing on the page tells a canvas that its text has to be drawn again. */
export async function withFont(then: () => void): Promise<void> {
  await document.fonts.load(`600 12px ${FONT}`);
  then();
}
