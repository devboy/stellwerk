/** The short name of a patch: without what follows a dash. */
export function patchName(name: string): string {
  const short = name.split(/\s[—–-]\s/)[0]!.trim();
  return short ? short[0]!.toLocaleUpperCase() + short.slice(1) : name;
}
