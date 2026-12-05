// -----------------------------------------------------------------------------
// A complete test world: the SDK's fake Gladys, the fake Hardcover API, a
// temporary /data and a manual clock, with the integration wired on top
// through registerHandlers. No timer runs unless `timers: true`: the tests
// read Hardcover with `world.hub.refresh()`.
// -----------------------------------------------------------------------------

import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createFakeGladys } from '@gladysassistant/integration-sdk/testing';
import { registerHandlers } from '../../src/app.js';
import { Store } from '../../src/store.js';
import { COVER, FakeHardcover, LIBRARY, TOKEN, networkOf } from './fakeHardcover.js';

process.env.LOG_LEVEL ??= 'silent';
process.env.TZ = 'UTC';

export const USER_ID = LIBRARY.me.id;

/** A manual clock: the day after the last change of the fixtures. */
export function createClock(start = Date.parse('2026-12-05T09:00:00Z')) {
  const clock = {
    time: start,
    now: () => clock.time,
    advance(ms) {
      clock.time += ms;
    },
  };
  return clock;
}

export const CONFIG = { api_token: TOKEN, language: 'en' };

export async function createWorld({
  clock = createClock(),
  server = new FakeHardcover(),
  config = CONFIG,
  devices = [],
  connect = true,
  dataDir = mkdtempSync(join(tmpdir(), 'gladys-hardcover-')),
  timings = {},
  timers = false,
} = {}) {
  const gladys = createFakeGladys({ config, devices });
  const app = registerHandlers(gladys, {
    store: new Store(dataDir),
    request: networkOf(server),
    timers,
    timings,
    now: clock.now,
  });
  if (connect) {
    await gladys.connect();
    await app.ready;
  }
  return { gladys, fake: gladys.fake, server, app, hub: app.hub, clock, dataDir };
}

export const accountDevice = (gladys) => gladys.externalIds('account', String(USER_ID)).device;
export const accountFeature = (gladys, key) =>
  gladys.externalIds('account', String(USER_ID)).feature(key);

export { COVER, FakeHardcover, TOKEN };
