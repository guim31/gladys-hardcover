// -----------------------------------------------------------------------------
// The hub: reads the Hardcover account on a timer of the container, publishes
// the states of its device when they change, fires the scene events, and
// serves the scene action and the widget.
//
// One reading every `pollIntervalMs` (30 minutes to 3 hours, configuration):
// one GraphQL query of five top-level fields (five requests of the quota of
// 60 a minute and 5,000 a day). The account (`me`) is read once per token.
//
// Scene events, compared with cursors kept under /data (announced once, also
// across restarts; the first reading of an account is the starting point):
// - a book finished: a book of the "Read" shelf whose last read date or read
//   count changed, finished in the last days (an import of old books is not
//   news);
// - the goal of the year reached: its progress reaches its target, once per goal.
//
// Gladys never polls the device (should_poll: false): the scene events must
// fire even before the device is added.
// -----------------------------------------------------------------------------

import { createHash } from 'node:crypto';
import { DEVICE_TRANSPORTS, createLogger } from '@gladysassistant/integration-sdk';
import { HardcoverClient, ERROR_KINDS } from './hardcover/client.js';
import {
  countOf,
  currentGoal,
  dayOf,
  parseFinished,
  parseReading,
  tokenExpiry,
} from './hardcover/model.js';
import { accountIds, buildAccountDevice, featureValues } from './devices.js';
import {
  ACTION_TEXT,
  ActionFailure,
  CONNECTION_TEXT,
  ERROR_TEXT,
  REPORT_TEXT,
  SUMMARY_TEXT,
  everyLanguage,
  labelled,
} from './texts.js';

const logger = createLogger({ name: 'hardcover-hub' });

// Widget keys (manifest `widgets`): permanent once published.
export const WIDGET_KEYS = Object.freeze({
  READING: 'reading',
});

// Scene trigger keys (manifest `scene_triggers`): permanent once published.
export const TRIGGERS = Object.freeze({
  BOOK_FINISHED: 'book_finished',
  GOAL_REACHED: 'goal_reached',
});

const DAY_MS = 24 * 60 * 60_000;

export const HUB_TIMINGS = {
  // A book finished with an older date is not announced (an import, a backfill).
  finishedMaxAgeDays: 3,
  // At most this many "book finished" events per reading.
  maxEventsPerRead: 5,
  // Republish an unchanged value this often (Gladys flags a value older than 48 h).
  heartbeatMs: 12 * 60 * 60_000,
  // The token expiry is announced this long before (when the token tells it).
  expiryWarningMs: 30 * DAY_MS,
  // Books in progress read per reading.
  readingLimit: 20,
  // The scene action reuses a reading younger than this.
  reuseReadingMs: 60_000,
};

const MAX_FINISHED = 300;

const emptySnapshot = () => ({
  reading: null,
  readThisYear: null,
  toRead: null,
  goal: null,
});

const emptySaved = (userId = null) => ({ userId, finished: null, goalsReached: null });

/** Image key of a cover: changes with the URL (the core caches an image by key). */
export function coverKey(bookId, url) {
  const hash = createHash('sha1').update(url).digest('hex').slice(0, 10);
  return `book-${bookId}-${hash}`;
}

export class HardcoverHub {
  /**
   * @param {object} options
   * @param {object} options.gladys GladysIntegration (or the SDK's fake Gladys)
   * @param {object} options.store persistence (src/store.js)
   * @param {Function} [options.request] HTTP seam (src/hardcover/http.js)
   * @param {boolean} [options.timers] periodic timer (off in tests)
   * @param {object} [options.timings] HUB_TIMINGS overrides
   * @param {() => number} [options.now]
   */
  constructor({ gladys, store, request, timers = true, timings, now }) {
    this.gladys = gladys;
    this.store = store;
    this.request = request;
    this.timersEnabled = timers;
    this.timings = { ...HUB_TIMINGS, ...timings };
    this.now = now ?? (() => Date.now());
    this.config = null;
    this.client = null;
    this.token = null;
    this.user = null;
    this.expiresAt = null;
    this.snapshot = emptySnapshot();
    this.reachable = null;
    this.readAt = null;
    this.error = null;
    /** Cover URL per image key, for the widget. */
    this.covers = new Map();
    /** Last value published per feature external id: { value, at }. */
    this.published = new Map();
    this.transport = null;
    this.connection = null;
    this.devicesKey = null;
    this.saved = emptySaved();
    this.timer = null;
    this.running = null;
    this.stopped = false;
    /** Problems already logged, by key: repeats go to debug. */
    this.warned = new Set();
  }

  // --- Logs ------------------------------------------------------------------

  /** Log a problem once (`level` warn or error), its repeats at debug. */
  problem(key, message, err, level = 'warn') {
    const args = err === undefined ? [message] : [message, err];
    if (this.warned.has(key)) {
      logger.debug(...args);
      return;
    }
    this.warned.add(key);
    logger[level](...args);
  }

  /** The problem `key` is gone: the next occurrence is logged again. */
  resolved(key, message) {
    if (this.warned.delete(key) && message) {
      logger.info(message);
    }
  }

  // --- Lifecycle -------------------------------------------------------------

  async start(config) {
    const saved = await this.store.load();
    this.saved = { ...emptySaved(), ...saved };
    await this.reconfigure(config);
  }

  /** Gladys reconnected (it restarted): send everything again. */
  async resync(config) {
    this.published.clear();
    this.transport = null;
    this.connection = null;
    this.devicesKey = null;
    await this.reconfigure(config);
  }

  async reconfigure(config) {
    this.config = config;
    if (config.token !== this.token) {
      this.token = config.token;
      this.client = config.token
        ? new HardcoverClient({ token: config.token, request: this.request })
        : null;
      this.user = null;
      this.expiresAt = tokenExpiry(config.token);
      this.snapshot = emptySnapshot();
      this.reachable = null;
      this.readAt = null;
      this.error = null;
      this.covers.clear();
      this.published.clear();
      this.transport = null;
      this.warned.delete('expiry');
    }
    try {
      await this.publishDevices();
      await this.refresh();
    } finally {
      // Even after a failure: the next tick tries again.
      this.schedule();
    }
  }

  async stop() {
    this.stopped = true;
    clearTimeout(this.timer);
    await this.running?.catch(() => {});
    await this.store.flush();
  }

  schedule() {
    clearTimeout(this.timer);
    if (!this.timersEnabled || this.stopped || !this.client) {
      return;
    }
    this.timer = setTimeout(async () => {
      try {
        await this.refresh();
        this.resolved('poll');
      } catch (err) {
        this.problem('poll', 'Reading failed', err, 'error');
      }
      this.schedule();
    }, this.config.pollIntervalMs);
  }

  // --- Reading Hardcover -------------------------------------------------------

  /** One reading. Concurrent calls share the reading in progress. */
  refresh() {
    if (this.running && this.runningClient === this.client) {
      return this.running;
    }
    // A reading of a previous configuration may still run: this one follows it.
    const previous = this.running ?? Promise.resolve();
    const run = previous
      .catch(() => {})
      .then(() => this.read())
      .finally(() => {
        if (this.running === run) {
          this.running = null;
        }
      });
    this.running = run;
    this.runningClient = this.client;
    return run;
  }

  async read() {
    const client = this.client;
    if (!client) {
      await this.afterChanges(false);
      return;
    }
    let changed;
    try {
      const before = JSON.stringify([this.snapshot, this.reachable]);
      await this.readAccount(client);
      if (client !== this.client) {
        return; // reconfigured meanwhile
      }
      if (this.error) {
        logger.info('Hardcover: connection restored');
      } else if (this.reachable === null) {
        logger.info('Hardcover: connected');
      }
      this.error = null;
      this.reachable = true;
      this.readAt = this.now();
      changed = JSON.stringify([this.snapshot, this.reachable]) !== before;
      this.warnExpiry();
      await this.publishDevices();
      await this.publishAccount();
    } catch (err) {
      if (!err.kind) {
        throw err;
      }
      if (client !== this.client) {
        return;
      }
      const wasError = this.error?.kind;
      this.error = { kind: err.kind, message: err.message };
      // A quota reached is a pause, not Hardcover down: the badge stays.
      if (err.kind !== ERROR_KINDS.RATE_LIMIT) {
        changed = this.reachable !== false;
        this.reachable = false;
      } else {
        changed = false;
      }
      // One warning when the problem starts (or changes), not one per reading.
      if (wasError !== err.kind) {
        logger.warn(`Hardcover: ${err.message}`);
      } else {
        logger.debug(`Hardcover: ${err.message} (again)`);
      }
    }
    await this.afterChanges(changed);
  }

  async readAccount(client) {
    const now = this.now();
    if (!this.user) {
      const user = await client.me();
      if (client !== this.client) {
        return;
      }
      this.user = user;
      if (this.saved.userId !== user.id) {
        // Another account: its cursors start again from now.
        this.saved = emptySaved(user.id);
        this.store.save(this.saved);
      }
    }
    const today = dayOf(now);
    const data = await client.reading(
      this.user.id,
      `${today.slice(0, 4)}-01-01`,
      this.timings.readingLimit,
    );
    if (client !== this.client) {
      return;
    }
    const reading = parseReading(data.reading);
    this.snapshot = {
      reading,
      readThisYear: countOf(data.read_this_year),
      toRead: countOf(data.to_read),
      goal: currentGoal(data.goals, today),
    };
    this.covers = new Map(
      reading.filter((book) => book.cover).map((book) => [coverKey(book.bookId, book.cover), book]),
    );
    await this.announceFinished(parseFinished(data.finished));
    await this.announceGoal(this.snapshot.goal);
  }

  /** Books finished since the previous reading. */
  async announceFinished(finished) {
    const current = Object.fromEntries(finished.map((book) => [book.id, book.signature]));
    if (!this.saved.finished || typeof this.saved.finished !== 'object') {
      this.saved.finished = current;
      this.store.save(this.saved);
      return;
    }
    const known = this.saved.finished;
    const fresh = finished.filter((book) => known[book.id] !== book.signature);
    if (fresh.length === 0) {
      return;
    }
    const merged = { ...known, ...current };
    const ids = Object.keys(merged);
    this.saved.finished = Object.fromEntries(
      ids.slice(Math.max(0, ids.length - MAX_FINISHED)).map((id) => [id, merged[id]]),
    );
    this.store.save(this.saved);
    const oldest = dayOf(this.now() - this.timings.finishedMaxAgeDays * DAY_MS);
    const tomorrow = dayOf(this.now() + DAY_MS);
    const announced = fresh
      // A day ahead tolerated: Hardcover may date the finish in another time zone.
      .filter((book) => book.date && book.date >= oldest && book.date <= tomorrow)
      .slice(0, this.timings.maxEventsPerRead)
      .reverse();
    for (const book of announced) {
      logger.debug(`Finished: "${book.title}"`);
      await this.fire(TRIGGERS.BOOK_FINISHED, {
        title: book.title,
        author: book.author,
        read_this_year: this.snapshot.readThisYear ?? 0,
      });
    }
  }

  /** The goal of the year reached: once per goal. */
  async announceGoal(goal) {
    const reached = goal && goal.progress >= goal.target;
    if (!Array.isArray(this.saved.goalsReached)) {
      this.saved.goalsReached = reached ? [goal.id] : [];
      this.store.save(this.saved);
      return;
    }
    if (!reached || this.saved.goalsReached.includes(goal.id)) {
      return;
    }
    this.saved.goalsReached = [...this.saved.goalsReached, goal.id].slice(-50);
    this.store.save(this.saved);
    logger.debug(`Goal ${goal.id} reached: ${goal.progress}/${goal.target}`);
    await this.fire(TRIGGERS.GOAL_REACHED, {
      goal: goal.target,
      progress: goal.progress,
      year: goal.year,
    });
  }

  /** Fire a scene event (the data keys are the ones the manifest declares). */
  async fire(key, data) {
    try {
      await this.gladys.publishSceneEvent(key, data);
      this.resolved('scene-event');
    } catch (err) {
      this.problem('scene-event', `Scene event ${key} refused: ${err.message}`);
    }
  }

  /** The token expires soon (when it tells its expiry): one warning in the logs. */
  warnExpiry() {
    if (this.expiringSoon()) {
      this.problem('expiry', `Hardcover: the API token expires on ${dayOf(this.expiresAt)}`);
    }
  }

  expiringSoon() {
    return this.expiresAt !== null && this.expiresAt - this.now() < this.timings.expiryWarningMs;
  }

  // --- Publishing to Gladys ----------------------------------------------------

  async publishDevices() {
    const devices = this.user
      ? [buildAccountDevice(this.gladys, this.user, this.config.language)]
      : [];
    const key = JSON.stringify(devices);
    if (key === this.devicesKey) {
      return;
    }
    // Even an empty list: the Discovery tab then shows no stale device.
    try {
      await this.gladys.publishDiscoveredDevices(devices);
      this.devicesKey = key;
      this.resolved('devices');
    } catch (err) {
      // Sent again at the next reading.
      this.problem('devices', `Devices refused: ${err.message}`);
    }
  }

  /** "Search" in the Discovery tab: publish the device again, read Hardcover. */
  async rediscover() {
    this.devicesKey = null;
    await this.publishDevices();
    await this.refresh();
  }

  /** The user added the device: its states sent before were dropped by Gladys. */
  async onDeviceCreated(device) {
    if (!this.user || device.external_id !== accountIds(this.gladys, this.user.id).device) {
      return;
    }
    await this.publishAccount({ force: true });
    // The badge sent before the device existed was dropped too.
    this.transport = null;
    await this.publishTransport();
    for (const key of Object.values(WIDGET_KEYS)) {
      this.gladys.requestWidgetRefresh(key);
    }
  }

  async publishAccount({ force = false } = {}) {
    if (!this.user) {
      return;
    }
    const now = this.now();
    const states = [];
    const values = featureValues(this.gladys, this.user.id, this.snapshot, this.config.language);
    for (const { externalId, value, text } of values) {
      if (value === null) {
        continue;
      }
      const last = this.published.get(externalId);
      if (!force && last && last.value === value && now - last.at < this.timings.heartbeatMs) {
        continue;
      }
      states.push(
        text
          ? { device_feature_external_id: externalId, text: String(value) }
          : { device_feature_external_id: externalId, state: value },
      );
    }
    if (states.length === 0) {
      return;
    }
    try {
      await this.gladys.publishStates(states);
      for (const state of states) {
        this.published.set(state.device_feature_external_id, {
          value: state.text ?? state.state,
          at: now,
        });
      }
      this.resolved('states');
    } catch (err) {
      this.problem('states', `States refused: ${err.message}`);
    }
  }

  async afterChanges(changed) {
    await this.publishTransport();
    await this.publishConnectionStatus();
    if (changed) {
      for (const key of Object.values(WIDGET_KEYS)) {
        this.gladys.requestWidgetRefresh(key);
      }
    }
  }

  async publishTransport() {
    if (this.reachable === null || !this.user) {
      return;
    }
    const transport = this.reachable ? DEVICE_TRANSPORTS.CLOUD : DEVICE_TRANSPORTS.UNREACHABLE;
    if (transport === this.transport) {
      return;
    }
    try {
      await this.gladys.publishTransports([
        { external_id: accountIds(this.gladys, this.user.id).device, transport },
      ]);
      this.transport = transport;
      this.resolved('transports');
    } catch (err) {
      this.problem('transports', `Transports refused: ${err.message}`);
    }
  }

  /** The status under the integration name. */
  connectionStatus() {
    if (!this.client) {
      return {
        connected: false,
        message: this.config?.incomplete ? CONNECTION_TEXT.invalid : CONNECTION_TEXT.noToken,
      };
    }
    if (this.error) {
      return {
        connected: false,
        message: everyLanguage(ERROR_TEXT[this.error.kind], (text, language) =>
          labelled('Hardcover', text, language).slice(0, 200),
        ),
      };
    }
    return { connected: true };
  }

  async publishConnectionStatus() {
    const status = this.connectionStatus();
    const key = JSON.stringify(status);
    if (key === this.connection) {
      return;
    }
    try {
      await this.gladys.setConnectionStatus(status.connected, status.message);
      this.connection = key;
      this.resolved('connection-status');
    } catch (err) {
      this.problem('connection-status', `Connection status refused: ${err.message}`);
    }
  }

  // --- Commands --------------------------------------------------------------------------

  /** Read Hardcover now; an ActionFailure when it cannot. */
  async readNow({ force = false } = {}) {
    if (!this.client) {
      throw new ActionFailure(ACTION_TEXT.noToken);
    }
    // A scene that runs often reuses a fresh reading: 5 requests of the quota each.
    const fresh = this.readAt !== null && this.now() - this.readAt < this.timings.reuseReadingMs;
    if (force || !fresh || this.error) {
      try {
        await this.refresh();
      } catch (err) {
        logger.error('Reading failed', err);
        throw new ActionFailure(
          everyLanguage(ERROR_TEXT[ERROR_KINDS.HTTP], (text, language) =>
            labelled('Hardcover', text, language),
          ),
        );
      }
    }
    const status = this.connectionStatus();
    if (!status.connected) {
      throw new ActionFailure(status.message);
    }
  }

  /**
   * The reading summary, as a sentence for a message or a spoken notification.
   * @returns {Promise<{ sentence: object, title: string, author: string, progress: number, read_this_year: number }>}
   */
  async summary() {
    await this.readNow();
    const { reading, readThisYear, goal } = this.snapshot;
    const book = reading?.[0] ?? null;
    return {
      sentence: everyLanguage(SUMMARY_TEXT, (text) =>
        [
          book ? text.reading(book.title, book.author, book.progress) : text.nothing(),
          readThisYear === null ? '' : text.year(readThisYear),
          goal ? text.goal(goal.progress, goal.target) : '',
        ]
          .filter(Boolean)
          .join(' ')
          .slice(0, 1000),
      ),
      title: book?.title ?? '',
      author: book?.author ?? '',
      progress: book?.progress ?? 0,
      read_this_year: readThisYear ?? 0,
    };
  }

  /** "Test the connection": read Hardcover now, one line. */
  async testConnection() {
    await this.readNow({ force: true });
    const { reading, readThisYear, goal } = this.snapshot;
    return everyLanguage(REPORT_TEXT, (text) =>
      [
        text.ok(this.user.username || this.user.id),
        text.reading(reading?.length ?? 0),
        text.year(readThisYear ?? 0),
        goal ? text.goal(goal.progress, goal.target) : '',
        this.expiresAt === null ? '' : text.expires(dayOf(this.expiresAt)),
      ]
        .filter(Boolean)
        .join(', ')
        .slice(0, 200),
    );
  }

  /** The bytes of a cover the widget declared. */
  async cover(imageKey) {
    const book = this.covers.get(imageKey);
    if (!book || !this.client) {
      throw new Error(`Unknown image ${imageKey}`);
    }
    return this.client.image(book.cover);
  }
}

export { ERROR_KINDS };
