import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DEFAULT_CONFIG, normalizeConfig, parseToken } from '../src/config.js';

test('the token is kept alone, whatever was copied around it', () => {
  assert.equal(parseToken('abcdefgh1234'), 'abcdefgh1234');
  assert.equal(parseToken('  Bearer abcdefgh1234 '), 'abcdefgh1234');
  assert.equal(parseToken('authorization: bearer abcdefgh1234'), 'abcdefgh1234');
  assert.equal(parseToken('"abcdefgh1234"'), 'abcdefgh1234');
  assert.equal(parseToken('two words here'), null);
  assert.equal(parseToken('short'), null);
  assert.equal(parseToken(''), null);
  assert.equal(parseToken(42), null);
});

test('normalizeConfig: defaults, incomplete configuration', () => {
  assert.deepEqual(normalizeConfig({}), {
    token: null,
    incomplete: false,
    pollIntervalMs: 30 * 60_000,
    language: DEFAULT_CONFIG.language,
  });
  assert.equal(normalizeConfig({ api_token: 'a b' }).incomplete, true);
  assert.deepEqual(
    normalizeConfig({ api_token: ' abcdefgh1234 ', poll_interval: '180', language: 'de' }),
    { token: 'abcdefgh1234', incomplete: false, pollIntervalMs: 180 * 60_000, language: 'de' },
  );
  // Nothing under 30 minutes, whatever is stored.
  assert.equal(normalizeConfig({ poll_interval: '5', language: 'it' }).pollIntervalMs, 1_800_000);
  assert.equal(normalizeConfig({ poll_interval: 60 }).pollIntervalMs, 3_600_000);
});
