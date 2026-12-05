// -----------------------------------------------------------------------------
// The Gladys device of the integration: one "Hardcover" device per account
// (identity `account:<Hardcover user id>`), read-only:
//   reading_title, reading_author (text/text): the book read last;
//   reading_progress (percent), books_reading, read_this_year, to_read,
//   goal (books to read this year), goal_progress (percent of the goal)
//   (counter-sensor/integer).
//
// should_poll: false: the integration reads Hardcover on its own timer (30
// minutes at least, src/hub.js).
// -----------------------------------------------------------------------------

import {
  DEVICE_FEATURE_CATEGORIES,
  DEVICE_FEATURE_TYPES,
  DEVICE_FEATURE_UNITS,
} from '@gladysassistant/integration-sdk';

export const ACCOUNT_TYPE = 'account';
export const USER_PARAM = 'HARDCOVER_USER';

// Suffixes of the feature external ids: permanent once published.
export const KEYS = Object.freeze({
  READING_TITLE: 'reading_title',
  READING_AUTHOR: 'reading_author',
  READING_PROGRESS: 'reading_progress',
  BOOKS_READING: 'books_reading',
  READ_THIS_YEAR: 'read_this_year',
  GOAL: 'goal',
  GOAL_PROGRESS: 'goal_progress',
  TO_READ: 'to_read',
});

// Feature names, per language (Gladys does not tell a device integration the
// user's language). Frozen at creation in Gladys.
export const NAMES = {
  en: {
    [KEYS.READING_TITLE]: 'Current book',
    [KEYS.READING_AUTHOR]: 'Author',
    [KEYS.READING_PROGRESS]: 'Reading progress',
    [KEYS.BOOKS_READING]: 'Books in progress',
    [KEYS.READ_THIS_YEAR]: 'Books read this year',
    [KEYS.GOAL]: 'Reading goal',
    [KEYS.GOAL_PROGRESS]: 'Goal progress',
    [KEYS.TO_READ]: 'Want to read',
  },
  fr: {
    [KEYS.READING_TITLE]: 'Livre en cours',
    [KEYS.READING_AUTHOR]: 'Auteur',
    [KEYS.READING_PROGRESS]: 'Progression de la lecture',
    [KEYS.BOOKS_READING]: 'Livres en cours',
    [KEYS.READ_THIS_YEAR]: 'Livres lus cette année',
    [KEYS.GOAL]: 'Objectif de lecture',
    [KEYS.GOAL_PROGRESS]: "Avancement de l'objectif",
    [KEYS.TO_READ]: 'À lire',
  },
  de: {
    [KEYS.READING_TITLE]: 'Aktuelles Buch',
    [KEYS.READING_AUTHOR]: 'Autor',
    [KEYS.READING_PROGRESS]: 'Lesefortschritt',
    [KEYS.BOOKS_READING]: 'Bücher in Arbeit',
    [KEYS.READ_THIS_YEAR]: 'Dieses Jahr gelesen',
    [KEYS.GOAL]: 'Leseziel',
    [KEYS.GOAL_PROGRESS]: 'Fortschritt des Ziels',
    [KEYS.TO_READ]: 'Will ich lesen',
  },
  es: {
    [KEYS.READING_TITLE]: 'Libro actual',
    [KEYS.READING_AUTHOR]: 'Autor',
    [KEYS.READING_PROGRESS]: 'Progreso de lectura',
    [KEYS.BOOKS_READING]: 'Libros en curso',
    [KEYS.READ_THIS_YEAR]: 'Libros leídos este año',
    [KEYS.GOAL]: 'Objetivo de lectura',
    [KEYS.GOAL_PROGRESS]: 'Avance del objetivo',
    [KEYS.TO_READ]: 'Por leer',
  },
};

// Shown in the text features when no book is in progress.
export const NOTHING = {
  en: 'No book in progress',
  fr: 'Aucun livre en cours',
  de: 'Kein Buch in Arbeit',
  es: 'Ningún libro en curso',
};

// Display bounds (the core never applies them on write).
const COUNTER_MAX = 100_000;
// A goal can be passed: 250 % shows a goal of 20 books with 50 read.
export const GOAL_PROGRESS_MAX = 1000;

const readOnly = { read_only: true, has_feedback: false };

const counter = (key, value, { max = COUNTER_MAX, unit } = {}) => ({
  key,
  definition: {
    ...readOnly,
    category: DEVICE_FEATURE_CATEGORIES.COUNTER_SENSOR,
    type: DEVICE_FEATURE_TYPES.SENSOR.INTEGER,
    ...(unit ? { unit } : {}),
    keep_history: true,
    min: 0,
    max,
  },
  value,
});

const textFeature = (key, value) => ({
  key,
  text: true,
  definition: {
    ...readOnly,
    category: DEVICE_FEATURE_CATEGORIES.TEXT,
    type: DEVICE_FEATURE_TYPES.TEXT.TEXT,
    keep_history: false,
    min: 0,
    max: 0,
  },
  value,
});

const current = (s) => (Array.isArray(s.reading) ? (s.reading[0] ?? null) : undefined);

// Order = display order in Gladys. `value(snapshot, language)` reads the
// snapshot of the hub; null: nothing to publish.
export const FEATURES = [
  textFeature(KEYS.READING_TITLE, (s, language) => {
    const book = current(s);
    return book === undefined ? null : (book?.title ?? NOTHING[language] ?? NOTHING.en);
  }),
  textFeature(KEYS.READING_AUTHOR, (s) => {
    const book = current(s);
    return book === undefined ? null : book?.author || '—';
  }),
  counter(
    KEYS.READING_PROGRESS,
    (s) => {
      const book = current(s);
      return book === undefined ? null : (book?.progress ?? 0);
    },
    { max: 100, unit: DEVICE_FEATURE_UNITS.PERCENT },
  ),
  counter(KEYS.BOOKS_READING, (s) => (Array.isArray(s.reading) ? s.reading.length : null), {
    max: 1000,
  }),
  counter(KEYS.READ_THIS_YEAR, (s) => s.readThisYear ?? null),
  // No goal this year: 0, so a goal of last year does not stay on display.
  counter(KEYS.GOAL, (s) => (s.reading === null ? null : (s.goal?.target ?? 0))),
  counter(
    KEYS.GOAL_PROGRESS,
    (s) => (s.reading === null ? null : s.goal ? Math.min(s.goal.percent, GOAL_PROGRESS_MAX) : 0),
    { max: GOAL_PROGRESS_MAX, unit: DEVICE_FEATURE_UNITS.PERCENT },
  ),
  counter(KEYS.TO_READ, (s) => s.toRead ?? null),
];

export const accountIds = (gladys, userId) => gladys.externalIds(ACCOUNT_TYPE, String(userId));

const namesOf = (language) => NAMES[language] ?? NAMES.en;

/** The discovery payload of the device of an account. */
export function buildAccountDevice(gladys, { id, username }, language = 'en') {
  const ids = accountIds(gladys, id);
  return {
    name: username ? `Hardcover ${username}`.slice(0, 100) : 'Hardcover',
    external_id: ids.device,
    should_poll: false,
    params: username ? [{ name: USER_PARAM, value: username }] : [],
    features: FEATURES.map(({ key, definition }) => ({
      ...definition,
      name: namesOf(language)[key],
      external_id: ids.feature(key),
    })),
  };
}

/**
 * The value of every feature (null: nothing to publish).
 * @returns {Array<{ key: string, externalId: string, value: number|string|null, text: boolean }>}
 */
export function featureValues(gladys, userId, snapshot, language = 'en') {
  const ids = accountIds(gladys, userId);
  return FEATURES.map(({ key, value, text = false }) => ({
    key,
    externalId: ids.feature(key),
    value: value(snapshot, language),
    text,
  }));
}
