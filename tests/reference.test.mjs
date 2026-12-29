import assert from 'node:assert/strict';
import test from 'node:test';
import { sermonReference } from '../dist-electron/shared/reference.cjs';

test('sermon captions preserve source accents and code casing and omit empty separators', () => {
  assert.equal(sermonReference(' Yo sé ', '60-0417s'), 'Yo sé • 60-0417s');
  assert.equal(sermonReference('Yo Sé','60-0417S'), 'Yo Sé • 60-0417S');
  assert.equal(sermonReference('La Fe', ''), 'La Fe');
});
