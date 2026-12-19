// Copyright (c) 2026 Dmytro Prytula
// SPDX-License-Identifier: MIT

import assert from "node:assert/strict";
import { test } from "node:test";
import { analyze } from "../src/engine.js";
import { EXAMPLES } from "../src/examples.js";
import { parseScene, storeScene } from "../src/scene.js";

test("every example can be calculated, drawn and stored", () => {
  assert.equal(new Set(EXAMPLES.map(([, name]) => name)).size, EXAMPLES.length);
  for (const [, name, scene] of EXAMPLES) {
    const results = analyze(scene);
    results.forEach(({ error }, i) => assert.equal(error, undefined, `${name}: ${scene.rows[i].latex}: ${error}`));
    assert.ok(results.some(({ plots }, i) => plots.length > 0 && !scene.rows[i].hidden), name);
    assert.equal(storeScene(parseScene(storeScene(scene))), storeScene(scene), name);
  }
});
