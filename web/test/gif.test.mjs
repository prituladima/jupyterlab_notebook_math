// Copyright (c) 2026 Dmytro Prytula
// SPDX-License-Identifier: MIT

import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import { choosePalette, darkPalette, GifWriter, paletteMapper, withDarkColors } from "../src/gif.js";
import { toBase64 } from "../src/png.js";

const WHITE = 0xFFFFFFFF, RED = 0xFF0000FF, BLUE = 0xFFFF0000;
/** 4 x 3 pixels, white but for one. */
const picture = (at, color) => Uint32Array.from({ length: 12 }, (_, i) => i === at ? color : WHITE);

/** AnimationTest.java reads the same file. */
export function example() {
  const pictures = [picture(0, RED), picture(6, BLUE), picture(6, BLUE), picture(11, RED)];
  const palette = choosePalette(pictures);
  const indices = pictures.map(paletteMapper(palette));
  const dark = darkPalette(palette, [[indices[0], picture(0, BLUE)]]);
  const writer = new GifWriter(4, 3, palette, dark);
  for (const numbers of indices) writer.add(numbers, 8);
  return { palette, indices, dark, gif: writer.end() };
}

test("the colors of pictures", () => {
  const { palette, indices } = example();
  assert.deepEqual([...palette].sort(), [[0, 0, 255], [255, 0, 0], [255, 255, 255]]);
  assert.deepEqual(palette[indices[0][0]], [255, 0, 0]);
  assert.deepEqual(palette[indices[1][6]], [0, 0, 255]);
  const many = choosePalette([Uint32Array.from({ length: 5000 }, (_, i) => (0xFF000000 | i * 3331) >>> 0)]);
  assert.equal(many.length, 255);  // one is for "as before"
});

test("a file with what changes", async () => {
  const { gif } = example();
  assert.equal(String.fromCharCode(...gif.subarray(0, 6)), "GIF89a");
  assert.equal(toBase64(gif), (await readFile(new URL("animation.gif.txt", import.meta.url), "utf8")).trim());
});

test("the colors for dark themes", () => {
  const { gif, palette, indices, dark } = example();
  const red = indices[0][0];
  assert.deepEqual(dark[red], [0, 0, 255]);
  const other = withDarkColors(gif);
  assert.deepEqual([...other.subarray(13 + 3 * red, 16 + 3 * red)], [0, 0, 255]);
  assert.deepEqual(other.subarray(13 + 768), gif.subarray(13 + 768));
  const plain = new GifWriter(4, 3, palette);
  plain.add(indices[0], 8);
  assert.equal(withDarkColors(plain.end()), null);
});
