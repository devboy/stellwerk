/** One finding for every match in the chosen files; binary ones are left out unless asked for. */
export const matches = ({ files, read }, chosen, pattern, message, { binary = false } = {}) =>
  files.filter(chosen).flatMap(file => {
    const text = read(file);
    if (!binary && text.includes('\0')) return [];
    return [...text.matchAll(pattern)].map(match => ({
      file,
      message: `line ${text.slice(0, match.index).split('\n').length}: ${message} (${match[0]})`,
    }));
  });
