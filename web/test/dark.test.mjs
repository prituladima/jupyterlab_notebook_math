// Copyright (c) 2026 Dmytro Prytula
// SPDX-License-Identifier: MIT

import assert from "node:assert/strict";
import { test } from "node:test";
import { readFileSync } from "node:fs";
import { colorInDark, turnedAround } from "../src/dark.js";
import { darkPictureIn, withDarkPicture } from "../src/png.js";
import { COLORS } from "../src/scene.js";

/** PictureTest.java reads the same file. */
test("a PNG with a picture for dark themes in it", () => {
  const png = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==";
  const both = withDarkPicture(png, btoa("dark"));
  assert.equal(both, readFileSync(new URL("dark.png.txt", import.meta.url), "utf8").trim());
  assert.equal(atob(darkPictureIn(both)), "dark");
  assert.equal(darkPictureIn(png), null);
});

test("a colour that is turned around twice is nearly the same", () => {
  for (const color of COLORS) {
    const rgb = [1, 3, 5].map((i) => parseInt(color.slice(i, i + 2), 16));
    turnedAround(turnedAround(rgb)).forEach((v, i) => assert.ok(Math.abs(v - rgb[i]) < 30, `${color} ${v}`));
  }
  assert.deepEqual(colorInDark([208, 67, 59]), [208, 67, 59]);
  assert.deepEqual(colorInDark([50, 50, 50]).map(Math.round), [205, 205, 205]);
});
