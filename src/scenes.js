// -----------------------------------------------------------------------------
// Scene action handlers (manifest `scene_actions`, Gladys 5.1+).
//
// Read the reading summary as a sentence, for a message or a spoken
// notification ("You are reading Dune by Frank Herbert, 42 % done. 12 book(s)
// read this year. Goal: 12 of 24."). Read-only.
// -----------------------------------------------------------------------------

import { pick } from './texts.js';

export const SCENE_ACTIONS = {
  async read_reading_summary(hub) {
    const summary = await hub.summary();
    return { ...summary, sentence: pick(summary.sentence, hub.config.language) };
  },
};
