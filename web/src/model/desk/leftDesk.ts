/** What is said when a new rack lands on a desk of its own, or nothing where it joins the one in view. */
export const leftDeskWords = (rack: string, joins: boolean): string | null =>
  joins ? null : `${rack} is under All racks`;
