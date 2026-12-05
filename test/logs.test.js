// -----------------------------------------------------------------------------
// What the integration writes at the default level (info): the lifecycle
// only. A normal reading writes nothing, a failure that repeats is logged
// once, and its end once. Never the token, never a title at info.
// -----------------------------------------------------------------------------

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { TOKEN, createWorld } from './helpers/world.js';

/** Capture the lines of the SDK logger at LOG_LEVEL=info. */
function captureLogs(t, level = 'info') {
  const previous = process.env.LOG_LEVEL;
  process.env.LOG_LEVEL = level;
  t.after(() => {
    process.env.LOG_LEVEL = previous;
  });
  const lines = [];
  const record =
    (stream) =>
    (...args) =>
      lines.push({
        stream,
        text: args.map((arg) => (arg instanceof Error ? arg.stack : String(arg))).join(' '),
      });
  t.mock.method(console, 'log', record('out'));
  t.mock.method(console, 'error', record('err'));
  return {
    lines,
    clear: () => lines.splice(0),
    texts: () => lines.map((line) => line.text),
  };
}

async function world(t, options = {}) {
  const w = await createWorld(options);
  t.after(() => w.app.stop());
  return w;
}

test('a normal reading cycle writes nothing at info, not even a title', async (t) => {
  const logs = captureLogs(t);
  const w = await world(t);
  assert.ok(
    logs.texts().some((text) => text.includes('connected')),
    'the start is logged',
  );
  logs.clear();
  for (let i = 0; i < 4; i += 1) {
    w.clock.advance(30 * 60_000);
    w.server.progress(9001, 300 + i * 10);
    await w.hub.refresh();
  }
  w.server.finish(9001, '2026-12-05');
  await w.hub.refresh();
  assert.equal(w.fake.sceneEvents.length, 1, 'an event was fired');
  assert.deepEqual(logs.texts(), []);
});

test('Hardcover down is logged once, and once when it is back', async (t) => {
  const logs = captureLogs(t);
  const w = await world(t);
  logs.clear();
  w.server.online = false;
  for (let i = 0; i < 5; i += 1) {
    await w.hub.refresh();
  }
  assert.equal(logs.lines.length, 1, logs.texts().join('\n'));
  assert.equal(logs.lines[0].stream, 'err');
  logs.clear();
  w.server.online = true;
  await w.hub.refresh();
  await w.hub.refresh();
  assert.equal(logs.lines.length, 1, logs.texts().join('\n'));
  assert.match(logs.lines[0].text, /connection restored/);
});

test('a refused token is logged once, never the token', async (t) => {
  const logs = captureLogs(t, 'debug');
  const w = await world(t, { config: { api_token: 'wrong-token-secret-42' } });
  for (let i = 0; i < 4; i += 1) {
    await w.hub.refresh();
  }
  const warnings = logs.lines.filter((line) => line.stream === 'err');
  assert.equal(warnings.length, 1, logs.texts().join('\n'));
  assert.match(warnings[0].text, /token refused/);
  assert.ok(!logs.texts().join('\n').includes('wrong-token-secret-42'), 'never the token');
});

test('LOG_LEVEL=debug shows the titles; never the token', async (t) => {
  const logs = captureLogs(t, 'debug');
  const w = await world(t);
  w.server.finish(9001, '2026-12-05');
  await w.hub.refresh();
  const text = logs.texts().join('\n');
  assert.match(text, /Finished: "Dune"/);
  assert.ok(!text.includes(TOKEN), 'never the token');
});
