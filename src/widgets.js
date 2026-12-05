// -----------------------------------------------------------------------------
// Dashboard widget (manifest `widgets`, Gladys 5.1+): `reading`, the books in
// progress on Hardcover with their covers, author and progress, and three
// tiles (books read this year, the goal, the "Want to read" shelf) that a
// setting hides.
//
// The figures are sent as values, not bound to device features, so the
// widget works before the device is added to Gladys.
//
// Covers: the content declares a key per book, Gladys asks for its bytes
// through onWidgetGetImage, and the hub reads the image from Hardcover: the
// browser never loads a third-party URL.
// -----------------------------------------------------------------------------

import { WIDGET_COLORS, validateWidgetImage } from '@gladysassistant/integration-sdk';
import { WIDGET_KEYS, coverKey } from './hub.js';
import { dayOf } from './hardcover/model.js';
import { pick } from './texts.js';

const MAX_ROWS = 8;
const MAX_IMAGE_BYTES = 300 * 1024;

export const TEXT = {
  configure: {
    en: 'Paste your Hardcover API token in the configuration of the integration.',
    fr: "Collez votre jeton d'API Hardcover dans la configuration de l'intégration.",
    de: 'Füge deinen Hardcover-API-Token in der Konfiguration der Integration ein.',
    es: 'Pegue su token de API de Hardcover en la configuración de la integración.',
  },
  unreachable: {
    en: 'Hardcover cannot be read: see the status of the integration.',
    fr: "Hardcover ne peut pas être lu : voyez l'état de l'intégration.",
    de: 'Hardcover kann nicht gelesen werden: Sieh dir den Status der Integration an.',
    es: 'No se puede leer Hardcover: consulte el estado de la integración.',
  },
  nothing: {
    en: 'No book in progress.',
    fr: 'Aucun livre en cours.',
    de: 'Kein Buch in Arbeit.',
    es: 'Ningún libro en curso.',
  },
  expires: {
    en: 'The API token expires on {day}: create a new one.',
    fr: "Le jeton d'API expire le {day} : créez-en un nouveau.",
    de: 'Der API-Token läuft am {day} ab: Erstelle einen neuen.',
    es: 'El token de API caduca el {day}: cree uno nuevo.',
  },
  readThisYear: {
    en: 'Read in {year}',
    fr: 'Lus en {year}',
    de: 'Gelesen {year}',
    es: 'Leídos en {year}',
  },
  goal: { en: 'Goal', fr: 'Objectif', de: 'Ziel', es: 'Objetivo' },
  toRead: { en: 'Want to read', fr: 'À lire', de: 'Will ich lesen', es: 'Por leer' },
};

const t = (text, language, values = {}) =>
  pick(text, language).replace(/\{(\w+)\}/g, (_, name) => String(values[name] ?? ''));
const fit = (text, max) => (text.length > max ? `${text.slice(0, max - 1).trimEnd()}…` : text);

function message(text, language) {
  return {
    ttl_seconds: 300,
    components: [{ type: 'text', variant: 'body', text: t(text, language) }],
  };
}

async function getReading(hub, { settings = {}, language = 'en' }) {
  if (!hub.client) {
    return message(TEXT.configure, language);
  }
  const { reading, readThisYear, toRead, goal } = hub.snapshot;
  if (reading === null) {
    return message(hub.error ? TEXT.unreachable : TEXT.nothing, language);
  }
  const components = [];
  if (hub.expiringSoon()) {
    components.push({
      type: 'text',
      variant: 'caption',
      text: fit(t(TEXT.expires, language, { day: dayOf(hub.expiresAt) }), 80),
    });
  }
  if (settings.show_stats !== false) {
    if (readThisYear !== null) {
      components.push({
        type: 'value',
        value: readThisYear,
        label: t(TEXT.readThisYear, language, { year: dayOf(hub.now()).slice(0, 4) }),
        icon: 'book',
      });
    }
    if (goal) {
      components.push({
        type: 'value',
        value: `${goal.progress}/${goal.target}`,
        label: t(TEXT.goal, language),
        icon: 'target',
        color: goal.progress >= goal.target ? WIDGET_COLORS.SUCCESS : WIDGET_COLORS.INFO,
      });
    }
    if (toRead !== null) {
      components.push({
        type: 'value',
        value: toRead,
        label: t(TEXT.toRead, language),
        icon: 'bookmark',
      });
    }
  }
  if (reading.length === 0) {
    components.push({ type: 'text', variant: 'body', text: t(TEXT.nothing, language) });
  } else {
    components.push({
      type: 'card-list',
      display: 'list',
      items: reading.slice(0, MAX_ROWS).map((book) => ({
        title: fit(book.title, 60),
        ...(book.author ? { subtitle: fit(book.author, 60) } : {}),
        ...(book.cover ? { image: coverKey(book.bookId, book.cover) } : {}),
        ...(book.progress === null
          ? {}
          : {
              badge: {
                text: `${book.progress} %`,
                color: book.progress >= 100 ? WIDGET_COLORS.SUCCESS : WIDGET_COLORS.INFO,
              },
            }),
      })),
    });
  }
  return { ttl_seconds: 300, components };
}

async function noAction(hub, { actionKey }) {
  throw new Error(`Unknown action ${actionKey}`);
}

/**
 * Bytes of a cover, as raw base64 (onWidgetGetImage). Only the keys the
 * widget declared, only from Hardcover.
 */
export async function getImage(hub, imageKey) {
  const body = await hub.cover(String(imageKey));
  if (!Buffer.isBuffer(body) || body.length === 0 || body.length > MAX_IMAGE_BYTES) {
    throw new Error(`Cover ${imageKey} is empty or too large`);
  }
  const image = body.toString('base64');
  // The checks of the core (format, header, size): refused here, explained in the logs.
  const problems = validateWidgetImage(image);
  if (problems.length > 0) {
    throw new Error(`Cover ${imageKey} refused: ${problems.join('; ')}`);
  }
  return image;
}

export const WIDGETS = {
  [WIDGET_KEYS.READING]: { get: getReading, action: noAction },
};
