// Copyright (c) 2026 Dmytro Prytula
// SPDX-License-Identifier: MIT

import assert from "node:assert/strict";
import { test } from "node:test";
import { axisTicks, changeScale, partOfPi, piLabel, readNumber, thin } from "../src/axes.js";
import { Frame, notablePoints, sampleFunction } from "../src/plot2d.js";
import { buildScene } from "../src/plot3d.js";
import { emptyScene, parseScene, storeScene } from "../src/scene.js";

const texts = (limits, options, length = 800) => axisTicks(limits, options, length, 85).labels.map(({ text }) => text).join(" ");

test("numbers on a normal axis", () => {
  assert.equal(texts([-10, 10], {}), "−10 −8 −6 −4 −2 0 2 4 6 8 10");
  assert.equal(texts([-1, 1], { step: 0.25 }), "−1 −0.75 −0.5 −0.25 0 0.25 0.5 0.75 1");
  assert.equal(texts([0, 10], { step: 3 }), "0 3 6 9");
  assert.equal(texts([-4, 7], { step: 1.5707963 }), "−π −π/2 0 π/2 π 3π/2 2π");
  assert.equal(texts([0, 1000], { step: 0.001 }), texts([0, 1000], {}));  // far too many
});

test("numbers on a logarithmic axis", () => {
  assert.equal(texts([-2, 2], { log: true }), "0.01 0.02 0.05 0.1 0.2 0.5 1 2 5 10 20 50 100");
  assert.equal(texts([0, 8], { log: true }), "1 10 100 1000 10000 10⁵ 10⁶ 10⁷ 10⁸");
  assert.equal(texts([0, 1], { log: true, step: 2 }), "1 2 4 8");
  assert.equal(texts([0, 0.2], { log: true }), "1 1.1 1.2 1.3 1.4 1.5");
  assert.ok(texts([-100, 100], { log: true }).split(" ").length < 20);
  const { lines } = axisTicks([0, 2], { log: true }, 800, 85);
  assert.equal(lines.length, 19);  // 1, 2, ..., 10, 20, ..., 100
});

test("only as many numbers as there is room for", () => {
  const ticks = axisTicks([0, 100], { step: 1 }, 800, 85);
  assert.equal(thin(ticks, 8, 30).map(({ text }) => text).slice(0, 3).join(" "), "0 5 10");
  assert.equal(thin(axisTicks([0, 2], { log: true }, 800, 85), 60, 50).map(({ text }) => text).join(" "), "1 10 100");
});

test("changing the kind of an axis and back", () => {
  assert.deepEqual(changeScale([-10, 10], true).map((v) => Math.round(v * 1e6) / 1e6), [-2, 1]);
  assert.deepEqual(changeScale(changeScale([-10, 10], true), false), [-10, 10]);
  assert.deepEqual(changeScale([0, 2], false), [1, 100]);
  assert.deepEqual(changeScale([-5, -1], true).map((v) => Math.round(v * 1e6) / 1e6), [-2, 1]);
});

test("typed numbers", () => {
  for (const [text, v] of [["2", 2], ["-.5", -0.5], ["1e6", 1e6], ["pi/2", Math.PI / 2], ["−2π", -2 * Math.PI], ["1/4", 0.25], ["3pi/4", 3 * Math.PI / 4]]) assert.equal(readNumber(text), v, text);
  for (const text of ["", "a", "1/", "/2", "1/0x"]) assert.ok(Number.isNaN(readNumber(text)), text);
  assert.ok(!Number.isFinite(readNumber("1/0")));
  assert.equal(piLabel(...partOfPi(-Math.PI / 6)), "−π/6");
  assert.equal(partOfPi(3), null);
});

test("curves on logarithmic axes", () => {
  const frame = new Frame({ x: 1, y: 1, w: 2, ratio: 1, log: "xy" }, 400, 400);
  const points = sampleFunction((x) => x * x, frame).flat().filter(([, y]) => y >= 0);
  for (const [px, py] of points) assert.ok(Math.abs(400 - py - 2 * px) < 0.01);  // a straight line
  assert.ok(Math.abs(frame.left - 1) < 1e-9 && Math.abs(frame.top - 100) < 1e-9);
  assert.equal(sampleFunction((x) => -x, frame).length, 0);
  assert.ok(notablePoints((x) => x, [(x) => 100 / x], frame).some(({ x, y }) => x === 10 && y === 10));
});

test("space with a logarithmic axis", () => {
  const view = { ...emptyScene().view3, z: [0, 4], log: "z" };
  const scene = buildScene([{ color: "#d0433b", plots: [{ type: "points3", points: [[0, 0, 100], [5, -5, 1]] }, { type: "vector3", to: [1, 1, 10] }], ranges: {} }], view);
  assert.deepEqual(scene.points.map(({ p }) => p), [[0, 0, 0], [1, -1, -1]]);
  assert.ok(scene.curves[0].points.flat().every(Number.isFinite));
});

test("they are stored", () => {
  const scene = { ...emptyScene(), mode: "2d", polar: true, view: { x: 1, y: 0, w: 4, ratio: 0.5, aspect: 0.7, stepy: 0.5, log: "x" } };
  assert.match(storeScene(scene), /settings: polar\nview 2d: x=1 y=0 w=4 ratio=0.5 aspect=0.7 stepy=0.5 log=x/);
  assert.deepEqual(parseScene(storeScene(scene)), scene);
  const space = { ...emptyScene(), mode: "3d", view3: { ...emptyScene().view3, stepz: 10, log: "yz" } };
  assert.deepEqual(parseScene(storeScene(space)), space);
  assert.throws(() => parseScene("mode: 2d\nview 2d: log=q"));
});
