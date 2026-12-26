import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const casePath = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  '../data/library/cases/case-from-lake/15u-portable/case.json',
);
const caseData = JSON.parse(await readFile(casePath, 'utf8'));

function rowPoint(row, bank, distanceMm) {
  const angle = (bank.tiltDeg * Math.PI) / 180;
  const distance = row.offsetMm + distanceMm;
  return {
    x: bank.xMm,
    y: bank.yMm - distance * Math.cos(angle),
    z: bank.zMm + distance * Math.sin(angle),
  };
}

test('case row planes meet at each adjacent row boundary', () => {
  const banks = new Map(caseData.banks.map(bank => [bank.id, bank]));
  const rows = [...caseData.rows].sort((a, b) => Number(a.id.slice(4)) - Number(b.id.slice(4)));

  for (let i = 0; i < rows.length - 1; i++) {
    const row = rows[i];
    const nextRow = rows[i + 1];
    const end = rowPoint(row, banks.get(row.bankId), row.pitchMm);
    const start = rowPoint(nextRow, banks.get(nextRow.bankId), 0);
    assert.ok(
      Math.hypot(end.x - start.x, end.y - start.y, end.z - start.z) <= 0.02,
      `${row.id} end ${JSON.stringify(end)} does not meet ${nextRow.id} start ${JSON.stringify(start)}`,
    );
  }
});
