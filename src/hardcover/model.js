// -----------------------------------------------------------------------------
// From the answers of the Hardcover API to plain values: the books in
// progress (title, author, progress, cover), the books finished last, the
// counts and the goal of the year. Every field is optional on the API side:
// nothing here trusts a shape.
// -----------------------------------------------------------------------------

const MAX_TITLE = 200;

const text = (value, max = MAX_TITLE) =>
  typeof value === 'string' ? value.replace(/\s+/g, ' ').trim().slice(0, max) : '';

const positive = (value) => {
  const number = Number(value);
  return Number.isFinite(number) && number > 0 ? number : null;
};

const asObject = (value) => {
  if (typeof value === 'string') {
    try {
      return JSON.parse(value);
    } catch {
      return null;
    }
  }
  return value && typeof value === 'object' ? value : null;
};

/** The local day of a time, YYYY-MM-DD (the supervisor sets TZ to the zone of Gladys). */
export function dayOf(at) {
  const date = new Date(at);
  const pad = (value) => String(value).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

/** The author of a book: the first contributor without a role (translators, illustrators come after). */
export function authorOf(book) {
  const contributors = asObject(book?.cached_contributors);
  if (!Array.isArray(contributors)) {
    return '';
  }
  const names = contributors
    .filter((entry) => entry && typeof entry === 'object')
    .map((entry) => ({
      name: text(entry.author?.name ?? entry.name, 100),
      role: entry.contribution,
    }))
    .filter((entry) => entry.name);
  const main = names.find((entry) => !entry.role || /^author$/i.test(entry.role)) ?? names[0];
  return main?.name ?? '';
}

/**
 * The cover URL of a book, only on a Hardcover host over https: the widget
 * fetches it from the container, nothing else is fetched.
 */
export function coverOf(book) {
  const image = asObject(book?.cached_image);
  const url = typeof image?.url === 'string' ? image.url : '';
  try {
    const parsed = new URL(url);
    return parsed.protocol === 'https:' &&
      (parsed.hostname === 'hardcover.app' || parsed.hostname.endsWith('.hardcover.app'))
      ? parsed.href
      : null;
  } catch {
    return null;
  }
}

/** Progress of a read in percent, from its pages or (an audiobook) its seconds. */
export function progressOf(read, book) {
  if (!read) {
    return null;
  }
  const seconds = positive(read.progress_seconds);
  const audio = positive(read.edition?.audio_seconds);
  if (seconds !== null && audio !== null) {
    return Math.min(100, Math.round((seconds / audio) * 100));
  }
  const pages = positive(read.edition?.pages) ?? positive(book?.pages);
  const done =
    read.progress_pages === null || read.progress_pages === undefined
      ? NaN
      : Number(read.progress_pages);
  if (pages === null || !Number.isFinite(done) || done < 0) {
    return null;
  }
  return Math.min(100, Math.round((done / pages) * 100));
}

/**
 * The books in progress, the most recently updated first.
 * @returns {Array<{ id: number, bookId: number, title: string, author: string, progress: number|null, pages: number|null, cover: string|null }>}
 */
export function parseReading(list) {
  if (!Array.isArray(list)) {
    return [];
  }
  return list
    .filter((entry) => entry && Number.isInteger(entry.id) && entry.book)
    .map((entry) => {
      const read = Array.isArray(entry.user_book_reads) ? entry.user_book_reads[0] : null;
      return {
        id: entry.id,
        bookId: Number.isInteger(entry.book.id) ? entry.book.id : entry.id,
        title: text(entry.book.title) || '?',
        author: authorOf(entry.book),
        progress: progressOf(read, entry.book),
        pages: positive(read?.edition?.pages) ?? positive(entry.book.pages),
        cover: coverOf(entry.book),
      };
    });
}

/**
 * The books read last: their signature changes when a book is finished (again).
 * @returns {Array<{ id: number, title: string, author: string, date: string|null, signature: string }>}
 */
export function parseFinished(list) {
  if (!Array.isArray(list)) {
    return [];
  }
  return list
    .filter((entry) => entry && Number.isInteger(entry.id))
    .map((entry) => {
      const date = /^\d{4}-\d{2}-\d{2}/.test(entry.last_read_date ?? '')
        ? entry.last_read_date.slice(0, 10)
        : null;
      return {
        id: entry.id,
        title: text(entry.book?.title) || '?',
        author: authorOf(entry.book),
        date,
        signature: `${date ?? ''}#${Number.isInteger(entry.read_count) ? entry.read_count : 0}`,
      };
    });
}

/** `aggregate.count` of a `*_aggregate` field. */
export function countOf(aggregate) {
  const count = aggregate?.aggregate?.count;
  return Number.isInteger(count) && count >= 0 ? count : null;
}

/**
 * The goal of today: a goal in books whose period contains today (a goal in
 * pages or hours is left out: the device and the texts speak of books).
 * @returns {{ id: number, target: number, progress: number, percent: number, metric: string, year: number }|null}
 */
export function currentGoal(goals, today) {
  if (!Array.isArray(goals)) {
    return null;
  }
  const valid = goals.filter(
    (goal) =>
      goal &&
      Number.isInteger(goal.id) &&
      positive(goal.goal) !== null &&
      typeof goal.start_date === 'string' &&
      typeof goal.end_date === 'string' &&
      goal.start_date.slice(0, 10) <= today &&
      today <= goal.end_date.slice(0, 10),
  );
  const chosen = valid.find((goal) => /book/i.test(goal.metric ?? ''));
  if (!chosen) {
    return null;
  }
  const target = Math.round(Number(chosen.goal));
  const progress = Math.max(0, Math.floor(Number(chosen.progress) || 0));
  return {
    id: chosen.id,
    target,
    progress,
    percent: Math.round((progress / target) * 100),
    metric: text(chosen.metric, 20) || 'book',
    year: Number(chosen.end_date.slice(0, 4)),
  };
}

/**
 * The expiry of a token when it is a JWT (the older tokens were): null otherwise.
 * @returns {number|null} milliseconds since the epoch
 */
export function tokenExpiry(token) {
  const parts = String(token ?? '').split('.');
  if (parts.length !== 3) {
    return null;
  }
  try {
    const payload = JSON.parse(Buffer.from(parts[1], 'base64url').toString('utf8'));
    return Number.isFinite(payload?.exp) ? payload.exp * 1000 : null;
  } catch {
    return null;
  }
}
