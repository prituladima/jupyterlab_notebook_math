// Copyright (c) 2026 Dmytro Prytula
// SPDX-License-Identifier: MIT

import assert from "node:assert/strict";
import { test } from "node:test";
import { evaluateScene, markdownOf, parseScene, phasesOf, sceneAt, storeScene } from "../src/scene.js";

const TEXT = "mode: 2d\nformula: y=\\sin(ax)\n  color: #d0433b\nformula: a=1\n  color: #2f6fb7\n  playing: yes\n  slider: 0..4";

test("a playing slider is stored", () => {
  assert.equal(parseScene(TEXT).rows[1].playing, true);
  assert.equal(storeScene(parseScene(TEXT)), TEXT);
});

test("it goes to one end, to the other, and is back", () => {
  const scene = parseScene(TEXT);
  const phases = phasesOf(scene);
  const at = (time) => sceneAt(scene, phases, time).rows[1].latex;
  assert.deepEqual([0, 0.125, 0.375, 0.5, 0.875].map(at), ["a=1", "a=2", "a=4", "a=3", "a=0"]);
  assert.equal(at(1), at(0));
  assert.equal(at(0.25), at(0.5));  // the same picture on the way back
  assert.equal(scene.rows[1].latex, "a=1");
});

test("sliders that stand still", () => {
  assert.deepEqual(phasesOf(parseScene(TEXT.replace("  playing: yes\n", ""))), []);
  assert.deepEqual(phasesOf(parseScene(TEXT.replace("a=1", "a=x"))), []);
});

test("without a graph it is a picture only when something moves", () => {
  const markdown = (text) => { const scene = parseScene(text); return markdownOf(scene, evaluateScene(scene).results); };
  const text = TEXT.replace("2d", "none");
  assert.equal(markdown(text), null);
  assert.match(markdown(text.replace("  playing: yes\n", "")), /a=1/);
});
