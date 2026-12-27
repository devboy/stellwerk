import { repeatedFields } from './fields.mjs';
import { pictureMetadata } from './metadata.mjs';
import { absolutePaths } from './paths.mjs';
import { unrecordedPictures } from './pictures.mjs';
import { borrowedInRenderings } from './renderings.mjs';
import { mailAddresses, privateWords, secrets } from './private.mjs';
import { forbiddenSources } from './sources.mjs';

const RULES = {
  pictures: unrecordedPictures,
  renderings: borrowedInRenderings,
  metadata: pictureMetadata,
  paths: absolutePaths,
  sources: forbiddenSources,
  mail: mailAddresses,
  secrets,
  private: privateWords,
  fields: repeatedFields,
};

export const checkContent = repository =>
  Object.entries(RULES).flatMap(([rule, find]) =>
    find(repository).map(({ file, message }) => `${rule}: ${file}: ${message}`),
  );
