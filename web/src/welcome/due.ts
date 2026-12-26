/** Whether the welcome still waits for an answer, has had one, or was never put up. */
export type Answer = 'open' | 'done' | null;

export type Visit = {
  answer: Answer;
  /** The page without a server; with one, the racks are the user's own from the start. */
  publicPage: boolean;
  /** Whether this browser had kept anything of the app when the page loaded. */
  visitedBefore: boolean;
  /** Whether the page was opened with a rack in its address. */
  link: boolean;
  /** Whether nothing can be worked on, as on a phone. */
  lookOnly: boolean;
};

/** Only a first visit of one's own is welcomed, until it has answered; after that only who asks for it. */
export function welcomeDue({ answer, publicPage, visitedBefore, link, lookOnly }: Visit): boolean {
  if (link || lookOnly) return false;
  return answer === 'open' || (answer === null && publicPage && !visitedBefore);
}
