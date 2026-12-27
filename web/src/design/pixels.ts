/** A custom property's length in pixels; the build writes them in rem. */
export function pixels(element: Element, name: string): number {
  const value = getComputedStyle(element).getPropertyValue(name).trim();
  return (
    parseFloat(value) * (value.endsWith('rem') ? parseFloat(getComputedStyle(document.documentElement).fontSize) : 1)
  );
}
