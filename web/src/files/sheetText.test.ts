import assert from 'node:assert/strict';
import test from 'node:test';
import { asUtf8Sheet } from './sheetText.ts';

const bytes = (text: string) => Uint8Array.from(text, letter => letter.charCodeAt(0));
const sheet = 'ModulesRack.row,Module.name,Vendor.name\n1,Zwilling,M\u00fcller\n';

test('a sheet saved as Windows-1252 keeps its umlauts, and other files stay as they are', async () => {
  const latin = new File([bytes(sheet)], 'rack.csv');
  assert.equal(await (await asUtf8Sheet(latin)).text(), sheet);
  for (const other of [new File([sheet], 'rack.csv'), new File([bytes('PK\u0003\u0004\u00ff\u00fe')], 'desk.zip')])
    assert.equal(await asUtf8Sheet(other), other);
});
