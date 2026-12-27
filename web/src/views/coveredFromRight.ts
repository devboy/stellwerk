import type { Covered } from './covered.ts';

/** Whether what lies over the right of a picture this wide reaches something that ends at `right`. */
export const coveredFromRight = ({ right: covered }: Covered, width: number, right: number): boolean =>
  covered > 0 && right > width - covered;
