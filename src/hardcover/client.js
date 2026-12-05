// -----------------------------------------------------------------------------
// Hardcover GraphQL client (https://docs.hardcover.app/api/getting-started/):
// `POST https://api.hardcover.app/v1/graphql`, the personal token in a Bearer
// header. Read-only: the integration never sends a mutation.
//
// Quotas of the free plan: 60 requests a minute, a burst of 10, 5,000 a day;
// every top-level field of a query costs one request. A reading costs 5 (one
// query of five fields), the account is read once an hour (1).
//
// Every failure becomes an Error carrying `kind` (ERROR_KINDS), the text of
// the status shown in Gladys. The token never appears in a message.
// -----------------------------------------------------------------------------

import { httpRequest } from './http.js';

export const API_URL = 'https://api.hardcover.app/v1/graphql';

// Hardcover asks scripts to describe themselves in the user agent.
export const USER_AGENT = 'gladys-hardcover (Gladys Assistant integration)';

export const ERROR_KINDS = Object.freeze({
  UNREACHABLE: 'unreachable',
  AUTH: 'auth',
  SCOPE: 'scope',
  RATE_LIMIT: 'rate_limit',
  HTTP: 'http',
});

// User book statuses (https://docs.hardcover.app/api/graphql/schemas/userbooks/).
export const STATUS = Object.freeze({ WANT_TO_READ: 1, READING: 2, READ: 3 });

export const ME_QUERY = 'query GladysMe { me { id username } }';

// Five top-level fields: five requests of the quota, under the burst of 10.
export const READING_QUERY = `query GladysReading($userId: Int!, $since: date!, $limit: Int!) {
  reading: user_books(
    where: { user_id: { _eq: $userId }, status_id: { _eq: ${STATUS.READING} } }
    order_by: { updated_at: desc_nulls_last }
    limit: $limit
  ) {
    id
    updated_at
    book { id title pages cached_contributors cached_image }
    user_book_reads(where: { finished_at: { _is_null: true } }, order_by: { id: desc }, limit: 1) {
      progress_pages
      progress_seconds
      edition { pages audio_seconds }
    }
  }
  finished: user_books(
    where: { user_id: { _eq: $userId }, status_id: { _eq: ${STATUS.READ} } }
    order_by: { last_read_date: desc_nulls_last }
    limit: 10
  ) {
    id
    last_read_date
    read_count
    book { id title cached_contributors }
  }
  read_this_year: user_books_aggregate(
    where: {
      user_id: { _eq: $userId }
      status_id: { _eq: ${STATUS.READ} }
      last_read_date: { _gte: $since }
    }
  ) {
    aggregate { count }
  }
  to_read: user_books_aggregate(
    where: { user_id: { _eq: $userId }, status_id: { _eq: ${STATUS.WANT_TO_READ} } }
  ) {
    aggregate { count }
  }
  goals(
    where: { user_id: { _eq: $userId }, archived: { _eq: false } }
    order_by: { end_date: desc }
    limit: 10
  ) {
    id
    goal
    metric
    progress
    start_date
    end_date
    state
  }
}`;

const failure = (kind, message, extra = {}) =>
  Object.assign(new Error(message), { kind, ...extra });

const NETWORK_CODES = new Set([
  'ECONNREFUSED',
  'ECONNRESET',
  'EHOSTUNREACH',
  'ENETUNREACH',
  'ENOTFOUND',
  'EAI_AGAIN',
  'ETIMEDOUT',
  'EPIPE',
]);

function parseJson(text) {
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}

/**
 * The Hardcover error of an answer: `{ error }`, or the code and the message
 * of the first GraphQL error (the message names a renamed field).
 */
function errorCode(body) {
  if (!body || typeof body !== 'object') {
    return '';
  }
  if (typeof body.error === 'string') {
    return body.error;
  }
  const first = Array.isArray(body.errors) ? body.errors[0] : null;
  if (typeof first === 'string') {
    return first;
  }
  return [first?.extensions?.code, first?.message].filter(Boolean).join(': ');
}

export class HardcoverClient {
  /**
   * @param {object} options
   * @param {string} options.token personal API token, without "Bearer"
   * @param {Function} [options.request] HTTP seam (src/hardcover/http.js)
   * @param {string} [options.url]
   */
  constructor({ token, request = httpRequest, url = API_URL }) {
    this.token = token;
    this.request = request;
    this.url = url;
  }

  /**
   * One GraphQL query. Resolves with `data`, rejects with a typed Error.
   * @param {string} query
   * @param {Record<string, unknown>} [variables]
   */
  async query(query, variables = {}) {
    let response;
    try {
      response = await this.request(this.url, {
        method: 'POST',
        headers: {
          authorization: `Bearer ${this.token}`,
          'user-agent': USER_AGENT,
        },
        json: { query, variables },
        timeoutMs: 25_000,
      });
    } catch (err) {
      const code = err.code ?? err.cause?.code;
      if (NETWORK_CODES.has(code) || /timed out|socket hang up/i.test(err.message)) {
        throw failure(
          ERROR_KINDS.UNREACHABLE,
          `Hardcover does not answer (${code ?? err.message})`,
        );
      }
      throw failure(ERROR_KINDS.UNREACHABLE, `Hardcover request failed: ${err.message}`);
    }
    const { status, headers = {} } = response;
    const body = parseJson(response.body);
    const code = errorCode(body);
    if (status === 401 || /invalid[-_]jwt|invalid_token|jwtexpired/i.test(code)) {
      throw failure(ERROR_KINDS.AUTH, `token refused (HTTP ${status}, ${code || 'no code'})`);
    }
    if (status === 403 && /scope/i.test(code)) {
      throw failure(ERROR_KINDS.SCOPE, `token without the needed scope (${body?.scope ?? code})`);
    }
    if (status === 429) {
      const retry = Number(headers['retry-after']);
      throw failure(ERROR_KINDS.RATE_LIMIT, 'rate limit reached (HTTP 429)', {
        retryAfterMs: Number.isFinite(retry) && retry > 0 ? retry * 1000 : null,
      });
    }
    if (status >= 500 || status === 408) {
      throw failure(ERROR_KINDS.UNREACHABLE, `Hardcover is unavailable (HTTP ${status})`);
    }
    if (status !== 200 || !body || typeof body !== 'object') {
      throw failure(ERROR_KINDS.HTTP, `unexpected answer (HTTP ${status}, ${code || 'no code'})`);
    }
    if (Array.isArray(body.errors) && body.errors.length > 0) {
      if (/access-denied|permission|scope/i.test(code)) {
        throw failure(ERROR_KINDS.SCOPE, `token without the needed scope (${code})`);
      }
      throw failure(ERROR_KINDS.HTTP, `GraphQL error: ${code.slice(0, 200)}`);
    }
    if (!body.data || typeof body.data !== 'object') {
      throw failure(ERROR_KINDS.HTTP, 'answer without data');
    }
    return body.data;
  }

  /** The account of the token: `{ id, username }`. */
  async me() {
    const data = await this.query(ME_QUERY);
    // `me` is a list in the Hasura schema of Hardcover.
    const me = Array.isArray(data.me) ? data.me[0] : data.me;
    if (!me || !Number.isInteger(me.id)) {
      throw failure(ERROR_KINDS.AUTH, 'token refused (no account behind it)');
    }
    return { id: me.id, username: typeof me.username === 'string' ? me.username : '' };
  }

  /**
   * Everything a reading needs, in one query.
   * @param {number} userId
   * @param {string} since first day of the year, YYYY-MM-DD
   * @param {number} limit books in progress to read
   */
  reading(userId, since, limit = 20) {
    return this.query(READING_QUERY, { userId, since, limit });
  }

  /** The bytes of a cover (an https URL of Hardcover, checked by the caller). */
  async image(url) {
    let response;
    try {
      response = await this.request(url, {
        headers: { 'user-agent': USER_AGENT },
        binary: true,
        timeoutMs: 15_000,
      });
    } catch (err) {
      throw failure(ERROR_KINDS.UNREACHABLE, `cover request failed: ${err.message}`);
    }
    if (response.status !== 200) {
      throw failure(ERROR_KINDS.HTTP, `cover answered HTTP ${response.status}`);
    }
    return response.body;
  }
}
