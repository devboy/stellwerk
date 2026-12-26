import type { ContractError } from '../generated/contracts.ts';

/** How every operation of the backend fails, whichever backend it is. */
export class BackendError extends Error {
  readonly kind: ContractError['kind'];

  constructor({ kind, error }: ContractError) {
    super(error);
    this.kind = kind;
  }
}

export const isKind = (cause: unknown, kind: ContractError['kind']) =>
  cause instanceof BackendError && cause.kind === kind;
