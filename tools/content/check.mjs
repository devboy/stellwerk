import { join } from 'node:path';
import { openRepository } from './repository.mjs';
import { checkContent } from './rules.mjs';

const repository = openRepository(process.argv[2] ?? join(import.meta.dirname, '../..'));
const problems = checkContent(repository);
if (problems.length) {
  console.error(
    `${problems.join('\n')}\n\n${problems.length} problem(s). See "Sources and pictures" in CONTRIBUTING.md.`,
  );
  process.exit(1);
}
