import type { Case } from '../../generated/contracts.ts';
import type { CaseBody } from '../cabinet.ts';
import { lakeBody } from './lake.ts';
import { travelBody } from './travel.ts';

const BODIES: Record<NonNullable<Case['body']>, CaseBody> = { lake: lakeBody, travel: travelBody };

export const bodyOf = ({ body = 'lake' }: Case): CaseBody => BODIES[body];
