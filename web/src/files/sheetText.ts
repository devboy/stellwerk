/**
 * A rack from ModularGrid that was saved again by a spreadsheet may be Windows-1252, where everything else here reads
 * UTF-8. Such a file is made UTF-8 as it comes in; every other one is left as it is.
 */
export async function asUtf8Sheet(file: File): Promise<File> {
  const bytes = await file.arrayBuffer();
  try {
    new TextDecoder('utf-8', { fatal: true }).decode(bytes);
    return file;
  } catch {
    const text = new TextDecoder('windows-1252').decode(bytes);
    return text.includes('ModulesRack.') ? new File([text], file.name, { type: file.type }) : file;
  }
}
