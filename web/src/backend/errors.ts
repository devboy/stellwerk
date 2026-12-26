import type { ContractError, CSVConflict } from '../generated/contracts.ts';

/** How every operation of the backend fails, whichever backend it is. */
export class BackendError extends Error {
  readonly kind: ContractError['kind'];
  readonly conflicts: readonly CSVConflict[];

  constructor({ kind, error, conflicts = [] }: ContractError) {
    super(error);
    this.kind = kind;
    this.conflicts = conflicts;
  }
}

export const isKind = (cause: unknown, kind: ContractError['kind']) =>
  cause instanceof BackendError && cause.kind === kind;
