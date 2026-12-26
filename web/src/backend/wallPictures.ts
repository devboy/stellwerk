/**
 * The pictures the user keeps for the walls of the studio. Only the server on their own computer has a folder of them;
 * the published site has none and asks for none.
 */
export async function localWallPictures(): Promise<string[]> {
  if (import.meta.env.MODE === 'static') return [];
  const folder = `${import.meta.env.BASE_URL}posters/`;
  const response = await fetch(folder);
  if (!response.ok) throw new Error(`${folder}: ${response.status}`);
  const names = (await response.json()) as string[];
  return names.map(name => folder + encodeURIComponent(name));
}
