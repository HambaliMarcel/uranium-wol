import assert from 'node:assert/strict';
import { test } from 'node:test';

import { en } from '@/i18n/en';
import { id } from '@/i18n/id';

/** Every path in a set of texts, such as "log.result.on". */
const paths = (texts, at = '') =>
  Object.entries(texts).flatMap(([key, value]) => (value && typeof value === 'object' ? paths(value, `${at}${key}.`) : [at + key]));

test('both languages have the same texts', () => {
  assert.deepEqual(paths(id).sort(), paths(en).sort());
});
