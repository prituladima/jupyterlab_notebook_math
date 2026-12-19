// Copyright (c) 2026 Dmytro Prytula
// SPDX-License-Identifier: MIT

import assert from "node:assert/strict";
import { test } from "node:test";
import { FormatError, readScene, writeScene } from "../src/format.js";
import { emptyScene, parseScene, storeScene } from "../src/scene.js";

const scene = {
  ...emptyScene(), mode: "3d", complex: true, grid: false,
  view3: { turn: 0.25, tilt: 1.5707963, scale: 1.5, x: [-3, 4.5], y: [0, 6.283185307], z: [-1, 1], before: { turn: 1, tilt: 0.5 } },
  view: { x: 1, y: -2, w: 12.5, ratio: 1, aspect: 0.77 },
  rows: [
    { type: "math", latex: "z=\\sin x\\cos y", color: "#d0433b", hidden: true, seeThrough: true },
    { type: "math", latex: "a=1", color: "#2f6fb7", slider: { min: -10, max: 10, step: 0.5 } },
    { type: "math", latex: "\\begin{cases}1 & x<0\\\\ 2 & x-->0\\end{cases}", color: "#2e8b57", fixed: true, ranges: { t: [0, 1], theta: [0, 6.2831853] } },
    { type: "note", text: "first: line\n\n  #%% and --> &gt; &amp;gt; Привіт\n| pipe" },
    { type: "math", latex: "" },
    { type: "note", text: "" },
  ],
};

test("a scene survives being text", () => {
  const text = writeScene(scene, emptyScene());
  assert.deepEqual(readScene(text, emptyScene()), { ...scene, view3: { ...scene.view3, y: [0, 6.2831853] } });
  assert.ok(!text.includes("-->"));
  assert.ok(text.split("\n").every((line) => !/^\s*#/.test(line)), text);
  assert.equal(writeScene(readScene(text, emptyScene()), emptyScene()), text);
  assert.deepEqual(readScene(writeScene(emptyScene(), emptyScene()), emptyScene()), emptyScene());
});

test("it is short and to the point", () => {
  const simple = { ...emptyScene(), mode: "2d", rows: [{ type: "math", latex: "y=\\sqrt{x}", color: "#d0433b" }] };
  assert.equal(storeScene(simple), "mode: 2d\nformula: y=\\sqrt{x}\n  color: #d0433b");
});

test("scenes of older versions, and broken ones", () => {
  assert.equal(parseScene(JSON.stringify(scene)).rows.length, 6);
  assert.equal(parseScene(storeScene(scene)).mode, "3d");
  assert.equal(parseScene("").mode, null);
  for (const broken of ["mode: 4d", "<<<<<<< HEAD\nmode: 2d", "mode: 2d\nformula: x\n=======\nformula: y", "  color: red", "view 3d: turn=a"]) {
    assert.throws(() => readScene(broken, emptyScene()), FormatError, broken);
  }
});
