// -----------------------------------------------------------------------------
// The hub against the fake Hardcover API: device states, the quota spent, the
// scene events and their cursors, the error answers of the real API, the
// actions and the connection status.
// -----------------------------------------------------------------------------

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { KEYS } from '../src/devices.js';
import { TRIGGERS, WIDGET_KEYS } from '../src/hub.js';
import { BURST, LIBRARY } from './helpers/fakeHardcover.js';
import {
  CONFIG,
  FakeHardcover,
  TOKEN,
  USER_ID,
  accountDevice,
  accountFeature,
  createClock,
  createWorld,
} from './helpers/world.js';

async function world(t, options) {
  const w = await createWorld(options);
  t.after(() => w.app.stop());
  return w;
}

const state = (w, key) => w.fake.lastState(accountFeature(w.gladys, key));
const events = (w, key) => w.fake.sceneEvents.filter((event) => event.key === key);
const apiCalls = (w) => w.server.requests.filter((request) => request.payload);

test('the device of the account carries the reading of the fixtures', async (t) => {
  const w = await world(t);
  const [device] = w.fake.discoveredDevices;
  assert.equal(device.external_id, accountDevice(w.gladys));
  assert.equal(device.name, 'Hardcover reader_example');
  assert.equal(device.should_poll, false);
  assert.deepEqual(device.params, [{ name: 'HARDCOVER_USER', value: 'reader_example' }]);
  assert.equal(state(w, KEYS.READING_TITLE), 'Dune');
  assert.equal(state(w, KEYS.READING_AUTHOR), 'Frank Herbert');
  assert.equal(state(w, KEYS.READING_PROGRESS), 47); // 287 of the 617 pages of the edition
  assert.equal(state(w, KEYS.BOOKS_READING), 2);
  assert.equal(state(w, KEYS.READ_THIS_YEAR), 2); // November and March, not 2025
  assert.equal(state(w, KEYS.GOAL), 12);
  assert.equal(state(w, KEYS.GOAL_PROGRESS), 17); // 2 of 12
  assert.equal(state(w, KEYS.TO_READ), 3);
  assert.equal(w.fake.connectionStatus.connected, true);
  assert.deepEqual(
    w.fake.transports.map((entry) => entry.transport),
    ['cloud'],
  );
});

test('the quota: the account once, then one request of five fields per reading', async (t) => {
  const w = await world(t);
  await w.hub.refresh();
  await w.hub.refresh();
  const calls = apiCalls(w);
  assert.deepEqual(
    calls.map((call) => call.fields.length),
    [1, 5, 5, 5],
  );
  for (const call of calls) {
    assert.equal(call.method, 'POST');
    assert.equal(call.headers.authorization, `Bearer ${TOKEN}`);
    assert.match(call.headers['user-agent'], /gladys-hardcover/);
    assert.ok(call.fields.length <= BURST);
  }
  assert.deepEqual(calls[1].payload.variables, { userId: USER_ID, since: '2026-01-01', limit: 20 });
});

test('a token copied with its "Bearer" prefix works', async (t) => {
  const w = await world(t, { config: { api_token: ` Bearer ${TOKEN} ` } });
  assert.equal(w.fake.connectionStatus.connected, true);
});

test('an audiobook: the progress is read from the seconds', async (t) => {
  const w = await world(t);
  const book = w.hub.snapshot.reading.find((item) => item.title === 'Le Petit Prince');
  assert.equal(book.progress, 50);
  assert.equal(book.author, 'Antoine de Saint-Exupéry'); // not the translator
});

test('a book finished fires book_finished once, with the count of the year', async (t) => {
  const w = await world(t);
  assert.equal(w.fake.sceneEvents.length, 0, 'the first reading is the starting point');
  w.server.finish(9001, '2026-12-05');
  await w.hub.refresh();
  await w.hub.refresh();
  assert.deepEqual(
    events(w, TRIGGERS.BOOK_FINISHED).map((event) => event.data),
    [{ title: 'Dune', author: 'Frank Herbert', read_this_year: 3 }],
  );
  assert.equal(state(w, KEYS.READING_TITLE), 'Le Petit Prince');
  assert.equal(state(w, KEYS.READ_THIS_YEAR), 3);
});

test('a re-read finished again is news again; an import of old reads is not', async (t) => {
  const w = await world(t);
  w.server.entry(9011).status_id = 2;
  await w.hub.refresh();
  w.server.entry(9011).user_book_reads = [{ progress_pages: 10, edition: { pages: 310 } }];
  w.server.finish(9011, '2026-12-05');
  w.server.addRead(9050, 'An Old Read', '2019-04-01');
  w.server.addRead(9051, 'Logged Late', '2026-10-01');
  await w.hub.refresh();
  assert.deepEqual(
    events(w, TRIGGERS.BOOK_FINISHED).map((event) => event.data.title),
    ['The Hobbit'],
  );
});

test('the goal of the year reached fires goal_reached once', async (t) => {
  const server = new FakeHardcover();
  server.library.goals[0].progress = 11;
  const w = await world(t, { server });
  server.finish(9001, '2026-12-05');
  await w.hub.refresh();
  server.finish(9002, '2026-12-05');
  await w.hub.refresh();
  assert.deepEqual(
    events(w, TRIGGERS.GOAL_REACHED).map((event) => event.data),
    [{ goal: 12, progress: 12, year: 2026 }],
  );
  assert.equal(state(w, KEYS.GOAL_PROGRESS), 108); // 13 of 12: past the goal
  assert.equal(state(w, KEYS.READING_TITLE), 'No book in progress');
  assert.equal(state(w, KEYS.READING_AUTHOR), '—');
  assert.equal(state(w, KEYS.READING_PROGRESS), 0);
});

test('a goal already reached at the first reading is not announced', async (t) => {
  const server = new FakeHardcover();
  server.library.goals[0].progress = 12;
  const w = await world(t, { server });
  server.finish(9001, '2026-12-05');
  await w.hub.refresh();
  assert.equal(events(w, TRIGGERS.GOAL_REACHED).length, 0);
});

test('no goal this year: the goal features fall to 0', async (t) => {
  const server = new FakeHardcover();
  const w = await world(t, { server });
  assert.equal(state(w, KEYS.GOAL), 12);
  server.library.goals = server.library.goals.slice(1);
  await w.hub.refresh();
  assert.equal(state(w, KEYS.GOAL), 0);
  assert.equal(state(w, KEYS.GOAL_PROGRESS), 0);
});

test('a finish dated a day ahead (another time zone) is announced', async (t) => {
  const w = await world(t);
  w.server.finish(9001, '2026-12-06');
  await w.hub.refresh();
  assert.equal(events(w, TRIGGERS.BOOK_FINISHED).length, 1);
});

test('the quota reached keeps the cloud badge; the scene action reuses a fresh reading', async (t) => {
  const w = await world(t);
  w.server.rateLimited = true;
  await w.hub.refresh();
  assert.equal(w.fake.transports.at(-1).transport, 'cloud');
  w.server.rateLimited = false;
  await w.hub.refresh();
  const before = apiCalls(w).length;
  await w.fake.sceneAction('read_reading_summary', {});
  await w.fake.sceneAction('read_reading_summary', {});
  assert.equal(apiCalls(w).length, before, 'a reading of less than a minute is reused');
  w.clock.advance(61_000);
  await w.fake.sceneAction('read_reading_summary', {});
  assert.equal(apiCalls(w).length, before + 1);
});

test('the device added gets its transport badge again', async (t) => {
  const w = await world(t);
  const before = w.fake.transports.length;
  await w.fake.deviceCreated(w.fake.discoveredDevices[0]);
  assert.equal(w.fake.transports.length, before + 1);
});

test('the cursors survive a restart: nothing is announced twice', async (t) => {
  const clock = createClock();
  const server = new FakeHardcover();
  const first = await createWorld({ clock, server });
  server.finish(9001, '2026-12-05');
  await first.hub.refresh();
  assert.equal(first.fake.sceneEvents.length, 1);
  await first.app.stop();
  const second = await world(t, { clock, server, dataDir: first.dataDir });
  await second.hub.refresh();
  assert.equal(second.fake.sceneEvents.length, 0);
});

test('another account starts its cursors again', async (t) => {
  const server = new FakeHardcover();
  const w = await world(t, { server });
  const other = structuredClone(LIBRARY);
  other.me = { id: 777, username: 'someone_else' };
  const otherServer = new FakeHardcover({ token: 'other-token-123', library: other });
  w.hub.request = (url, options) => otherServer.handle(url, options);
  otherServer.finish(9001, '2026-12-05');
  await w.fake.configUpdated({ api_token: 'other-token-123', language: 'en' });
  assert.equal(w.hub.saved.userId, 777);
  assert.equal(w.fake.sceneEvents.length, 0);
});

test('a refused token: no device, a status that says to create a new one', async (t) => {
  const w = await world(t, { config: { api_token: 'wrong-token-1234' } });
  assert.deepEqual(w.fake.discoveredDevices, []);
  assert.equal(w.fake.connectionStatus.connected, false);
  assert.match(w.fake.connectionStatus.message.en, /^Hardcover: token refused or expired/);
  assert.match(w.fake.connectionStatus.message.fr, /^Hardcover : jeton refusé ou expiré/);
});

test('a token without the library or goal permission says which one is missing', async (t) => {
  const w = await world(t, { server: new FakeHardcover({ scopes: false }) });
  assert.match(w.fake.connectionStatus.message.en, /lacks a permission/);
});

test('the quota reached, then Hardcover down: offline, the last values kept', async (t) => {
  const w = await world(t);
  w.server.rateLimited = true;
  await w.hub.refresh();
  assert.match(w.fake.connectionStatus.message.de, /Anfragekontingent erreicht/);
  w.server.rateLimited = false;
  w.server.online = false;
  await w.hub.refresh();
  assert.match(w.fake.connectionStatus.message.es, /no responde/);
  assert.equal(w.fake.transports.at(-1).transport, 'unreachable');
  assert.equal(state(w, KEYS.READING_TITLE), 'Dune');
  w.server.online = true;
  await w.hub.refresh();
  assert.equal(w.fake.connectionStatus.connected, true);
  assert.equal(w.fake.transports.at(-1).transport, 'cloud');
});

test('no token: a status, no request, no device', async (t) => {
  const w = await world(t, { config: {} });
  assert.equal(w.server.requests.length, 0);
  assert.match(w.fake.connectionStatus.message.en, /Paste your Hardcover API token/);
  const garbled = await world(t, { config: { api_token: 'a b' } });
  assert.match(garbled.fake.connectionStatus.message.en, /does not look like/);
});

test('the device added: every state sent again, the widget refreshed', async (t) => {
  const w = await world(t);
  const before = w.fake.states.length;
  await w.fake.deviceCreated(w.fake.discoveredDevices[0]);
  assert.equal(w.fake.states.length - before, 8);
  assert.equal(w.fake.widgetRefreshes.at(-1), WIDGET_KEYS.READING);
});

test('test_connection: the account and the figures; a refused token in red', async (t) => {
  const w = await world(t);
  let ack = await w.fake.action('test_connection', {});
  assert.equal(ack.success, true, ack.error);
  assert.equal(
    ack.data.message.en,
    'Hardcover: connected as reader_example, 2 book(s) in progress, 2 read this year, goal 2/12',
  );
  const refused = await world(t, { config: { api_token: 'wrong-token-1234' } });
  ack = await refused.fake.action('test_connection', {});
  assert.equal(ack.success, false);
  assert.match(ack.error.fr, /jeton refusé/);
});

test('read_reading_summary: a sentence; without a token, an error in red', async (t) => {
  const w = await world(t, { config: { ...CONFIG, language: 'fr' } });
  let ack = await w.fake.sceneAction('read_reading_summary', {});
  assert.equal(ack.success, true, ack.error);
  assert.deepEqual(ack.data.outputs, {
    sentence:
      'Vous lisez Dune de Frank Herbert, à 47 %. 2 livre(s) lu(s) cette année. Objectif : 2 sur 12.',
    title: 'Dune',
    author: 'Frank Herbert',
    progress: 47,
    read_this_year: 2,
  });
  const empty = await world(t, { config: {} });
  ack = await empty.fake.sceneAction('read_reading_summary', {});
  assert.equal(ack.success, false);
  assert.equal(ack.error.fr, "Aucun jeton d'API Hardcover n'est configuré.");
  w.server.online = false;
  w.clock.advance(61_000); // past the reuse of a fresh reading
  ack = await w.fake.sceneAction('read_reading_summary', {});
  assert.equal(ack.success, false);
  assert.match(ack.error.en, /does not answer/);
});

test('a token that tells its expiry: reported, and announced a month before', async (t) => {
  const exp = Math.floor(Date.parse('2026-12-20T00:00:00Z') / 1000);
  const token = `eyJhbGciOiJIUzI1NiJ9.${Buffer.from(JSON.stringify({ exp })).toString('base64url')}.c2ln`;
  const w = await world(t, {
    server: new FakeHardcover({ token }),
    config: { api_token: token, language: 'en' },
  });
  const ack = await w.fake.action('test_connection', {});
  assert.match(ack.data.message.en, /token valid until 2026-12-20$/);
  const content = (await w.fake.widgetGet(WIDGET_KEYS.READING, { settings: {}, language: 'en' }))
    .data.content;
  assert.equal(
    content.components[0].text,
    'The API token expires on 2026-12-20: create a new one.',
  );
});

test('the container reads Hardcover on its own timer, without onPoll', async (t) => {
  // Mocked before the start: the timer of a 60-minute interval must not stay armed for real.
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const w = await world(t, { timers: true, config: { ...CONFIG, poll_interval: '60' } });
  const before = apiCalls(w).length;
  t.mock.timers.tick(59 * 60_000);
  assert.equal(apiCalls(w).length, before);
  t.mock.timers.tick(60_000);
  await w.hub.running;
  assert.equal(apiCalls(w).length, before + 1);
});
