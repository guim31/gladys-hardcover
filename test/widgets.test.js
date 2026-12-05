// -----------------------------------------------------------------------------
// The reading widget: valid content for the core in every state (configured
// or not, Hardcover down, every language), covers served from Hardcover only
// for the keys it declared, the figures hidden by their setting.
// -----------------------------------------------------------------------------

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { validateWidgetContent } from '@gladysassistant/integration-sdk';
import { WIDGET_KEYS } from '../src/hub.js';
import { COVER, FakeHardcover, createWorld } from './helpers/world.js';

async function world(t, options) {
  const w = await createWorld(options);
  t.after(() => w.app.stop());
  return w;
}

async function content(w, language = 'en', settings = {}) {
  const ack = await w.fake.widgetGet(WIDGET_KEYS.READING, { settings, language });
  assert.equal(ack.success, true, ack.error);
  const { content: value } = ack.data;
  assert.deepEqual(validateWidgetContent(value), [], language);
  return value;
}

test('the widget is valid in every language and state', async (t) => {
  const configured = await world(t);
  const empty = await world(t, { config: {} });
  const refused = await world(t, { config: { api_token: 'wrong-token-1234' } });
  const nothing = new FakeHardcover();
  for (const entry of nothing.library.user_books) {
    if (entry.status_id === 2) entry.status_id = 1;
  }
  const idle = await world(t, { server: nothing });
  for (const w of [configured, empty, refused, idle]) {
    for (const language of ['en', 'fr', 'de', 'es']) {
      await content(w, language);
      await content(w, language, { show_stats: false });
    }
  }
});

test('the books in progress with their covers, the figures of the year', async (t) => {
  const w = await world(t);
  const { components } = await content(w, 'fr');
  assert.deepEqual(
    components.filter((c) => c.type === 'value').map((c) => [c.label, c.value]),
    [
      ['Lus en 2026', 2],
      ['Objectif', '2/12'],
      ['À lire', 3],
    ],
  );
  const list = components.find((c) => c.type === 'card-list');
  assert.deepEqual(
    list.items.map((item) => [item.title, item.subtitle, item.badge.text]),
    [
      ['Dune', 'Frank Herbert', '47 %'],
      ['Le Petit Prince', 'Antoine de Saint-Exupéry', '50 %'],
    ],
  );
  assert.match(list.items[0].image, /^book-312460-[0-9a-f]{10}$/);
  const hidden = await content(w, 'fr', { show_stats: false });
  assert.equal(hidden.components.filter((c) => c.type === 'value').length, 0);
});

test('covers come from Hardcover, only for the keys the widget declared', async (t) => {
  const w = await world(t);
  const { components } = await content(w);
  const key = components.find((c) => c.type === 'card-list').items[0].image;
  const ack = await w.fake.widgetGetImage(key);
  assert.equal(ack.success, true, ack.error);
  assert.equal(ack.data.image, COVER.toString('base64'));
  assert.equal(
    w.server.requests.at(-1).url,
    'https://assets.hardcover.app/edition/0000001/dune-example.jpeg',
  );
  for (const other of ['book-1-0000000000', '../etc/passwd', 'book-200002-x']) {
    assert.equal((await w.fake.widgetGetImage(other)).success, false, other);
  }
});

test('a cover outside Hardcover is never fetched', async (t) => {
  const server = new FakeHardcover();
  server.entry(9001).book.cached_image = { url: 'http://192.0.2.1/cover.jpg' };
  const w = await world(t, { server });
  const { components } = await content(w);
  assert.equal(components.find((c) => c.type === 'card-list').items[0].image, undefined);
});
