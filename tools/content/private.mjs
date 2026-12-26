import { matches } from './text.mjs';

const MAIL =
  /[\w.+-]+@(?!(?:users\.noreply\.github\.com|example\.(?:com|org|net))\b)[a-z0-9-]+(?:\.[a-z0-9-]+)*\.[a-z]{2,}\b/gi;
const SECRET =
  /\bgh[oprsu]_[A-Za-z0-9]{36}\b|\bgithub_pat_\w{50,}|\bAKIA[0-9A-Z]{16}\b|\bsk-[\w-]{32,}|-----BEGIN [A-Z ]*PRIVATE KEY-----/g;

export const mailAddresses = repository => matches(repository, () => true, MAIL, 'mail address');

export const secrets = repository => matches(repository, () => true, SECRET, 'key or token');

/** The maintainer's own list, which is private itself and therefore never committed. */
export const privateWords = repository =>
  repository.privateWords.flatMap(word =>
    matches(repository, () => true, new RegExp(word, 'g'), 'on your list of private words'),
  );
