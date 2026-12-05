// -----------------------------------------------------------------------------
// Integration configuration: defaults (they mirror the `default` values of the
// manifest `config_schema`, see test/manifest.test.js) and normalization, so
// the rest of the code never deals with strings, blanks or `undefined`.
//
// One Hardcover account: a personal API token, a reading interval (30 minutes
// at least: the API allows 60 requests a minute and 5,000 a day, and a
// reading list changes slowly) and the language of the names.
// -----------------------------------------------------------------------------

export const LANGUAGES = ['en', 'fr', 'de', 'es'];

// Reading intervals offered in the configuration, in minutes.
export const POLL_INTERVALS = ['30', '60', '180'];

export const DEFAULT_CONFIG = {
  api_token: '',
  poll_interval: '30',
  language: 'fr',
};

/**
 * The token as Hardcover shows it may be copied with its "Bearer " prefix, or
 * wrapped in quotes: keep the token itself.
 * @param {unknown} raw
 * @returns {string|null}
 */
export function parseToken(raw) {
  if (typeof raw !== 'string') {
    return null;
  }
  const token = raw
    .trim()
    .replace(/^["']|["']$/g, '')
    .replace(/^(authorization:\s*)?bearer\s+/i, '')
    .trim();
  // A token is one word of printable characters: anything else would break the header.
  return /^[\x21-\x7e]{8,4096}$/.test(token) ? token : null;
}

/**
 * @param {Record<string, unknown>} raw the configuration returned by the SDK
 */
export function normalizeConfig(raw = {}) {
  const source = raw && typeof raw === 'object' ? raw : {};
  const pick = (key, list) => {
    const value = source[key] === undefined || source[key] === null ? '' : String(source[key]);
    return list.includes(value) ? value : DEFAULT_CONFIG[key];
  };
  const typed = typeof source.api_token === 'string' ? source.api_token.trim() : '';
  const token = parseToken(typed);
  return {
    token,
    // Something typed, but not usable: the status says so.
    incomplete: Boolean(typed) && !token,
    pollIntervalMs: Number(pick('poll_interval', POLL_INTERVALS)) * 60_000,
    language: LANGUAGES.includes(source.language) ? source.language : DEFAULT_CONFIG.language,
  };
}
