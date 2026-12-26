/** The examples as the Open page lists them, and what choosing one does. */
import type { Example, SavedFile } from '../generated/contracts.ts';
import { counted } from '../model/counted.ts';

export type ExampleItem = { name: string; title: string; detail: string; counts: string };

export const exampleItems = (examples: readonly Example[]): ExampleItem[] =>
  examples.map(({ name, title, description, racks, modules, devices }) => ({
    name,
    title,
    detail: description,
    counts: `${counted(racks, 'rack')} · ${devices ? counted(devices, 'device') : counted(modules, 'module')}`,
  }));

/**
 * Hands an example on as a file that was chosen. It carries no passport, so what opens it takes it for new and adds it
 * beside what is here.
 */
export async function addExample(
  load: (name: string) => Promise<SavedFile>,
  name: string,
  open: (file: File) => unknown,
) {
  const shipped = await load(name);
  await open(new File([shipped.content], shipped.name, { type: shipped.mediaType }));
}
