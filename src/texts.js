// -----------------------------------------------------------------------------
// Texts the integration sends to Gladys outside the widgets (src/widgets.js):
// connection status, errors, the "Test the connection" report, the sentence
// of the scene action. Four languages, the four of the Gladys interface;
// German says "du", Spanish "usted". test/i18n.test.js checks every table.
// -----------------------------------------------------------------------------

import { ERROR_KINDS } from './hardcover/client.js';

/**
 * A failed action: Gladys shows in red what a handler throws, in green what
 * it returns. The message is the multi-language object.
 */
export class ActionFailure extends Error {
  constructor(text) {
    super(text.en);
    this.message = text;
  }
}

export const INIT_FAILED = {
  en: 'Initialization failed, check the integration logs.',
  fr: "L'initialisation a échoué, consultez les logs de l'intégration.",
  de: 'Initialisierung fehlgeschlagen, sieh dir die Protokolle der Integration an.',
  es: 'La inicialización ha fallado, consulte los registros de la integración.',
};

export const CONNECTION_TEXT = {
  noToken: {
    en: 'Paste your Hardcover API token in the configuration (hardcover.app/account/api).',
    fr: "Collez votre jeton d'API Hardcover dans la configuration (hardcover.app/account/api).",
    de: 'Füge deinen Hardcover-API-Token in der Konfiguration ein (hardcover.app/account/api).',
    es: 'Pegue su token de API de Hardcover en la configuración (hardcover.app/account/api).',
  },
  invalid: {
    en: 'This does not look like a Hardcover API token: copy it again from hardcover.app/account/api.',
    fr: "Ceci ne ressemble pas à un jeton d'API Hardcover : recopiez-le depuis hardcover.app/account/api.",
    de: 'Das sieht nicht nach einem Hardcover-API-Token aus: Kopiere ihn erneut von hardcover.app/account/api.',
    es: 'Esto no parece un token de API de Hardcover: cópielo de nuevo desde hardcover.app/account/api.',
  },
};

// One short explanation per error kind (src/hardcover/client.js).
export const ERROR_TEXT = {
  [ERROR_KINDS.UNREACHABLE]: {
    en: 'the Hardcover API does not answer',
    fr: "l'API Hardcover ne répond pas",
    de: 'die Hardcover-API antwortet nicht',
    es: 'la API de Hardcover no responde',
  },
  [ERROR_KINDS.AUTH]: {
    en: 'token refused or expired: create a new one on hardcover.app/account/api',
    fr: 'jeton refusé ou expiré : créez-en un nouveau sur hardcover.app/account/api',
    de: 'Token abgelehnt oder abgelaufen: Erstelle einen neuen auf hardcover.app/account/api',
    es: 'token rechazado o caducado: cree uno nuevo en hardcover.app/account/api',
  },
  [ERROR_KINDS.SCOPE]: {
    en: 'the token lacks a permission: library, goals and profile reading',
    fr: 'il manque une permission au jeton : lecture de la bibliothèque, des objectifs et du profil',
    de: 'dem Token fehlt eine Berechtigung: Bibliothek, Ziele und Profil lesen',
    es: 'al token le falta un permiso: lectura de la biblioteca, los objetivos y el perfil',
  },
  [ERROR_KINDS.RATE_LIMIT]: {
    en: 'request quota reached, next try later',
    fr: 'quota de requêtes atteint, nouvel essai plus tard',
    de: 'Anfragekontingent erreicht, neuer Versuch später',
    es: 'cuota de peticiones alcanzada, nuevo intento más tarde',
  },
  [ERROR_KINDS.HTTP]: {
    en: 'unexpected answer, see the logs',
    fr: 'réponse inattendue, voir les logs',
    de: 'unerwartete Antwort, sieh in den Protokollen nach',
    es: 'respuesta inesperada, consulte los registros',
  },
};

// The "Test the connection" report.
export const REPORT_TEXT = {
  en: {
    ok: (user) => `Hardcover: connected as ${user}`,
    reading: (count) => `${count} book(s) in progress`,
    year: (count) => `${count} read this year`,
    goal: (progress, target) => `goal ${progress}/${target}`,
    expires: (day) => `token valid until ${day}`,
  },
  fr: {
    ok: (user) => `Hardcover : connecté en tant que ${user}`,
    reading: (count) => `${count} livre(s) en cours`,
    year: (count) => `${count} lu(s) cette année`,
    goal: (progress, target) => `objectif ${progress}/${target}`,
    expires: (day) => `jeton valable jusqu'au ${day}`,
  },
  de: {
    ok: (user) => `Hardcover: verbunden als ${user}`,
    reading: (count) => `${count} Buch/Bücher in Arbeit`,
    year: (count) => `${count} dieses Jahr gelesen`,
    goal: (progress, target) => `Ziel ${progress}/${target}`,
    expires: (day) => `Token gültig bis ${day}`,
  },
  es: {
    ok: (user) => `Hardcover: conectado como ${user}`,
    reading: (count) => `${count} libro(s) en curso`,
    year: (count) => `${count} leído(s) este año`,
    goal: (progress, target) => `objetivo ${progress}/${target}`,
    expires: (day) => `token válido hasta el ${day}`,
  },
};

// The sentence of the "Read my reading summary" scene action.
export const SUMMARY_TEXT = {
  en: {
    reading: (title, author, progress) =>
      `You are reading ${title}${author ? ` by ${author}` : ''}${progress === null ? '' : `, ${progress} % done`}.`,
    nothing: () => 'No book in progress on Hardcover.',
    year: (count) => `${count} book(s) read this year.`,
    goal: (progress, target) => `Goal: ${progress} of ${target}.`,
  },
  fr: {
    reading: (title, author, progress) =>
      `Vous lisez ${title}${author ? ` de ${author}` : ''}${progress === null ? '' : `, à ${progress} %`}.`,
    nothing: () => 'Aucun livre en cours sur Hardcover.',
    year: (count) => `${count} livre(s) lu(s) cette année.`,
    goal: (progress, target) => `Objectif : ${progress} sur ${target}.`,
  },
  de: {
    reading: (title, author, progress) =>
      `Du liest ${title}${author ? ` von ${author}` : ''}${progress === null ? '' : `, zu ${progress} %`}.`,
    nothing: () => 'Kein Buch in Arbeit auf Hardcover.',
    year: (count) => `${count} Buch/Bücher dieses Jahr gelesen.`,
    goal: (progress, target) => `Ziel: ${progress} von ${target}.`,
  },
  es: {
    reading: (title, author, progress) =>
      `Está leyendo ${title}${author ? ` de ${author}` : ''}${progress === null ? '' : `, al ${progress} %`}.`,
    nothing: () => 'Ningún libro en curso en Hardcover.',
    year: (count) => `${count} libro(s) leído(s) este año.`,
    goal: (progress, target) => `Objetivo: ${progress} de ${target}.`,
  },
};

// Errors of the scene action (shown in Gladys).
export const ACTION_TEXT = {
  noToken: {
    en: 'No Hardcover API token is configured.',
    fr: "Aucun jeton d'API Hardcover n'est configuré.",
    de: 'Kein Hardcover-API-Token ist konfiguriert.',
    es: 'No hay ningún token de API de Hardcover configurado.',
  },
};

export const LANGUAGE_FALLBACK = 'en';

/** "Name: text", with the space French puts before a colon. */
export const labelled = (name, text, language) =>
  `${name}${language === 'fr' ? ' : ' : ': '}${text}`;
export const pick = (text, language) => text[language] ?? text[LANGUAGE_FALLBACK];

/** Every language of a table, rendered by `render(table[language], language)`. */
export const everyLanguage = (table, render) =>
  Object.fromEntries(
    Object.entries(table).map(([language, text]) => [language, render(text, language)]),
  );
