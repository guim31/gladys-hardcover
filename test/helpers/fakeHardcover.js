// -----------------------------------------------------------------------------
// An in-memory Hardcover API, faithful to its documentation
// (https://docs.hardcover.app/api/getting-started/): one GraphQL endpoint
// taking POST requests with a Bearer token, the error answers captured from
// the real API (fixtures/hardcover/errors.json), the quota cost of a request
// (one per top-level field, a burst of 10), and the covers on
// assets.hardcover.app. It answers the two operations of the integration
// (GladysMe, GladysReading) from an editable library, applying their filters
// the way Hasura does. Anything else is an "invalid_query".
// -----------------------------------------------------------------------------

import { readFileSync } from 'node:fs';
import { API_URL, ME_QUERY, READING_QUERY } from '../../src/hardcover/client.js';

const load = (name) =>
  JSON.parse(readFileSync(new URL(`../fixtures/hardcover/${name}`, import.meta.url), 'utf8'));

export const ERRORS = load('errors.json');
export const LIBRARY = load('library.json');
export const COVER = readFileSync(new URL('../fixtures/hardcover/cover.jpeg', import.meta.url));
export const TOKEN = 'hc-test-token-0123456789';
export const BURST = 10;

const json = (status, body, headers = {}) => ({
  status,
  headers: { 'content-type': 'application/json; charset=utf-8', ...headers },
  body: JSON.stringify(body),
});

const fromFixture = ({ status, headers, body }) => ({
  status,
  headers,
  body: JSON.stringify(body),
});

/** The top-level fields of a query (what the quota counts). */
export function topLevelFields(query) {
  const body = query.slice(query.indexOf('{') + 1, query.lastIndexOf('}'));
  const fields = [];
  let depth = 0;
  for (const match of body.matchAll(/[{}()]|[A-Za-z_][\w]*(\s*:\s*[A-Za-z_]\w*)?/g)) {
    const token = match[0];
    if (token === '{' || token === '(') {
      depth += 1;
    } else if (token === '}' || token === ')') {
      depth -= 1;
    } else if (depth === 0) {
      fields.push(token.replace(/\s/g, ''));
    }
  }
  return fields;
}

export class FakeHardcover {
  constructor({ token = TOKEN, library = LIBRARY, scopes = true } = {}) {
    this.token = token;
    this.library = structuredClone(library);
    this.scopes = scopes;
    this.online = true;
    this.rateLimited = false;
    this.requests = [];
  }

  // --- Edits of the library ------------------------------------------------------

  entry(id) {
    return this.library.user_books.find((entry) => entry.id === id);
  }

  /** Finish a book on a day: Read shelf, one more read, the goal counts it. */
  finish(id, day) {
    const entry = this.entry(id);
    entry.status_id = 3;
    entry.last_read_date = day;
    entry.read_count = (entry.read_count ?? 0) + 1;
    entry.updated_at = `${day}T20:00:00+00:00`;
    const goal = this.library.goals.find(
      (item) => item.start_date <= day && day <= item.end_date && !item.archived,
    );
    if (goal) {
      goal.progress += 1;
    }
  }

  /** Add a book to the Read shelf (an import of old reads, for instance). */
  addRead(id, title, day) {
    this.library.user_books.push({
      id,
      status_id: 3,
      updated_at: `${day}T20:00:00+00:00`,
      last_read_date: day,
      read_count: 1,
      book: { id: id + 100_000, title, cached_contributors: [], cached_image: {} },
      user_book_reads: [],
    });
  }

  progress(id, pages) {
    this.entry(id).user_book_reads[0].progress_pages = pages;
  }

  // --- The network ---------------------------------------------------------------

  async handle(url, { method = 'GET', headers = {}, json: payload, binary } = {}) {
    if (!this.online) {
      throw Object.assign(new Error('connect ECONNREFUSED'), { code: 'ECONNREFUSED' });
    }
    const target = new URL(url);
    if (target.hostname === 'assets.hardcover.app') {
      this.requests.push({ url, method, headers });
      return { status: 200, headers: { 'content-type': 'image/jpeg' }, body: binary ? COVER : '' };
    }
    if (url !== API_URL) {
      return json(404, { error: 'Not found' });
    }
    const request = { url, method, headers, payload, fields: [] };
    this.requests.push(request);
    if (method !== 'POST' || !payload) {
      return json(400, { error: 'Malformed request body' });
    }
    if (!headers.authorization) {
      return fromFixture(ERRORS.no_header);
    }
    if (headers.authorization !== `Bearer ${this.token}`) {
      return fromFixture(ERRORS.invalid_token);
    }
    if (this.rateLimited) {
      return fromFixture(ERRORS.too_many_requests);
    }
    const fields = topLevelFields(payload.query);
    request.fields = fields;
    if (fields.length > BURST) {
      return json(403, { errors: ['request_exceeds_capacity'], message: 'Too many fields' });
    }
    if (payload.query === ME_QUERY) {
      return json(200, { data: { me: [structuredClone(this.library.me)] } });
    }
    if (payload.query === READING_QUERY) {
      if (!this.scopes) {
        return fromFixture(ERRORS.insufficient_scope);
      }
      return json(200, { data: this.reading(payload.variables ?? {}) });
    }
    return json(400, { error: 'invalid_query', error_description: 'Unknown operation' });
  }

  reading({ userId, since, limit }) {
    if (!Number.isInteger(userId) || !/^\d{4}-\d{2}-\d{2}$/.test(since ?? '')) {
      throw new Error(`Bad variables ${JSON.stringify({ userId, since })}`);
    }
    // Every entry belongs to the account of the token.
    const mine = userId === this.library.me.id ? this.library.user_books : [];
    const withStatus = (status) => mine.filter((entry) => entry.status_id === status);
    const book = (entry, keys) =>
      Object.fromEntries(keys.map((key) => [key, entry.book[key] ?? null]));
    const desc = (key) => (a, b) => String(b[key] ?? '').localeCompare(String(a[key] ?? ''));
    return {
      reading: withStatus(2)
        .sort(desc('updated_at'))
        .slice(0, limit)
        .map((entry) => ({
          id: entry.id,
          updated_at: entry.updated_at,
          book: book(entry, ['id', 'title', 'pages', 'cached_contributors', 'cached_image']),
          user_book_reads: structuredClone(entry.user_book_reads.slice(0, 1)),
        })),
      finished: withStatus(3)
        .sort(desc('last_read_date'))
        .slice(0, 10)
        .map((entry) => ({
          id: entry.id,
          last_read_date: entry.last_read_date,
          read_count: entry.read_count,
          book: book(entry, ['id', 'title', 'cached_contributors']),
        })),
      read_this_year: {
        aggregate: {
          count: withStatus(3).filter((entry) => (entry.last_read_date ?? '') >= since).length,
        },
      },
      to_read: { aggregate: { count: withStatus(1).length } },
      goals: this.library.goals
        .filter((goal) => !goal.archived)
        .sort(desc('end_date'))
        .map(({ id, goal, metric, progress, start_date, end_date, state }) => ({
          id,
          goal,
          metric,
          // `numeric` comes as a JSON number from Hasura.
          progress,
          start_date,
          end_date,
          state,
        })),
    };
  }
}

/** The `request` seam of the client, answered by the fake API. */
export const networkOf = (server) => (url, options) => server.handle(url, options);
