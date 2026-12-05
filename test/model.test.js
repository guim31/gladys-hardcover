// -----------------------------------------------------------------------------
// The parsing of the Hardcover answers, and the client against the error
// answers captured from the real API.
// -----------------------------------------------------------------------------

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ERROR_KINDS, HardcoverClient, READING_QUERY } from '../src/hardcover/client.js';
import {
  authorOf,
  countOf,
  coverOf,
  currentGoal,
  parseFinished,
  progressOf,
  tokenExpiry,
} from '../src/hardcover/model.js';
import { ERRORS, topLevelFields } from './helpers/fakeHardcover.js';

test('the reading query costs five requests, under the burst of 10', () => {
  assert.deepEqual(topLevelFields(READING_QUERY), [
    'reading:user_books',
    'finished:user_books',
    'read_this_year:user_books_aggregate',
    'to_read:user_books_aggregate',
    'goals',
  ]);
});

test('authors, covers, progress and counts from loose shapes', () => {
  assert.equal(
    authorOf({ cached_contributors: '[{"author":{"name":"Ursula K. Le Guin"}}]' }),
    'Ursula K. Le Guin',
  );
  assert.equal(
    authorOf({ cached_contributors: [{ name: 'Only A Name', contribution: 'Editor' }] }),
    'Only A Name',
  );
  assert.equal(authorOf({}), '');
  assert.equal(
    coverOf({ cached_image: { url: 'https://assets.hardcover.app/a.jpg' } }),
    'https://assets.hardcover.app/a.jpg',
  );
  assert.equal(coverOf({ cached_image: { url: 'http://assets.hardcover.app/a.jpg' } }), null);
  assert.equal(coverOf({ cached_image: { url: 'https://hardcover.app.example.org/a.jpg' } }), null);
  assert.equal(progressOf({ progress_pages: 50 }, { pages: 200 }), 25);
  assert.equal(progressOf({ progress_pages: 500, edition: { pages: 200 } }, {}), 100);
  assert.equal(progressOf({ progress_pages: null }, { pages: 200 }), null);
  assert.equal(progressOf({ progress_pages: 10 }, {}), null);
  assert.equal(countOf({ aggregate: { count: 4 } }), 4);
  assert.equal(countOf({}), null);
  assert.deepEqual(
    parseFinished([{ id: 1, last_read_date: '2026-05-01', read_count: 2, book: { title: 'A' } }]),
    [{ id: 1, title: 'A', author: '', date: '2026-05-01', signature: '2026-05-01#2' }],
  );
});

test('the goal of today: a book goal whose period contains today', () => {
  const goals = [
    {
      id: 1,
      goal: 5000,
      metric: 'page',
      progress: 10,
      start_date: '2026-01-01',
      end_date: '2026-12-31',
    },
    {
      id: 2,
      goal: 20,
      metric: 'book',
      progress: 25,
      start_date: '2026-01-01',
      end_date: '2026-12-31',
    },
    {
      id: 3,
      goal: 10,
      metric: 'book',
      progress: 1,
      start_date: '2027-01-01',
      end_date: '2027-12-31',
    },
  ];
  assert.deepEqual(currentGoal(goals, '2026-06-01'), {
    id: 2,
    target: 20,
    progress: 25,
    percent: 125,
    metric: 'book',
    year: 2026,
  });
  assert.equal(currentGoal(goals, '2025-06-01'), null);
  // A goal in pages is not a goal in books.
  assert.equal(currentGoal(goals.slice(0, 1), '2026-06-01'), null);
});

test('the expiry of a JWT token; none for an opaque one', () => {
  const payload = Buffer.from(JSON.stringify({ exp: 1_800_000_000 })).toString('base64url');
  assert.equal(tokenExpiry(`h.${payload}.s`), 1_800_000_000_000);
  assert.equal(tokenExpiry('opaque-token'), null);
  assert.equal(tokenExpiry('a.b.c'), null);
});

test('the client turns the real error answers into kinds, without the token', async () => {
  const cases = [
    [ERRORS.invalid_token, ERROR_KINDS.AUTH],
    [ERRORS.insufficient_scope, ERROR_KINDS.SCOPE],
    [ERRORS.too_many_requests, ERROR_KINDS.RATE_LIMIT],
    [
      { status: 503, headers: {}, body: { error: 'Service temporarily unavailable' } },
      ERROR_KINDS.UNREACHABLE,
    ],
    [
      {
        status: 200,
        headers: {},
        body: {
          errors: [{ message: 'field "x" not found', extensions: { code: 'validation-failed' } }],
        },
      },
      ERROR_KINDS.HTTP,
    ],
    [
      {
        status: 200,
        headers: {},
        body: { errors: [{ message: 'denied', extensions: { code: 'access-denied' } }] },
      },
      ERROR_KINDS.SCOPE,
    ],
    [{ status: 200, headers: {}, body: '<html>' }, ERROR_KINDS.HTTP],
  ];
  const renamed = new HardcoverClient({
    token: 't0123456789',
    request: async () => ({
      status: 200,
      headers: {},
      body: JSON.stringify({
        errors: [
          { message: "field 'cached_image' not found", extensions: { code: 'validation-failed' } },
        ],
      }),
    }),
  });
  await assert.rejects(renamed.me(), /validation-failed: field 'cached_image' not found/);
  for (const [answer, kind] of cases) {
    const client = new HardcoverClient({
      token: 'secret-token-xyz',
      request: async () => ({
        ...answer,
        body: typeof answer.body === 'string' ? answer.body : JSON.stringify(answer.body),
      }),
    });
    await assert.rejects(client.me(), (err) => {
      assert.equal(err.kind, kind, JSON.stringify(answer.body));
      assert.ok(!err.message.includes('secret-token-xyz'));
      return true;
    });
  }
  const limited = new HardcoverClient({
    token: 't0123456789',
    request: async () => ({ ...ERRORS.too_many_requests, body: '{}' }),
  });
  await assert.rejects(limited.me(), (err) => err.retryAfterMs === 12_000);
  const down = new HardcoverClient({
    token: 't0123456789',
    request: async () => {
      throw Object.assign(new Error('getaddrinfo ENOTFOUND'), { code: 'ENOTFOUND' });
    },
  });
  await assert.rejects(down.me(), (err) => err.kind === ERROR_KINDS.UNREACHABLE);
});
