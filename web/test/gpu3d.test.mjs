// Copyright (c) 2026 Dmytro Prytula
// SPDX-License-Identifier: MIT

import assert from "node:assert/strict";
import { test } from "node:test";
import { samplesFor, shortName } from "../src/gpu3d.js";

test("the name of a graphics card", () => {
  assert.equal(shortName("ANGLE (Apple, ANGLE Metal Renderer: Apple M2 Pro, Unspecified Version)"), "Apple M2 Pro");
  assert.equal(shortName("ANGLE (Intel, Mesa Intel(R) Xe Graphics (TGL GT2), OpenGL ES 3.2)"), "Mesa Intel(R) Xe Graphics (TGL GT2)");
  assert.equal(shortName("Apple GPU"), "Apple GPU");  // Safari
});

test("a Retina screen needs fewer samples", () => {
  assert.equal(samplesFor(1, 32), 8);
  assert.equal(samplesFor(2, 32), 4);
  assert.equal(samplesFor(1, 4), 4);  // what graphics cards of Apple have
});
