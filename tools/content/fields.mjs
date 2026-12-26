const DATA = /^(data|tools\/faceplates\/modules)\/.+\.json$/;
const TOKENS = /("(?:[^"\\]|\\.)*")(\s*:)?|[{}]/g;

/** A JSON reader silently takes the last of two fields of one name, so the first is lost without a word. */
export function repeatedFields(repository) {
  return repository.files
    .filter(file => DATA.test(file))
    .flatMap(file => {
      const open = [];
      const problems = [];
      for (const [token, text, colon] of repository.read(file).matchAll(TOKENS)) {
        if (token === '{') open.push(new Set());
        else if (token === '}') open.pop();
        else if (colon) {
          const name = JSON.parse(text);
          if (open.at(-1).has(name))
            problems.push({ file, message: `the field "${name}" is given twice in one object` });
          open.at(-1).add(name);
        }
      }
      return problems;
    });
}
