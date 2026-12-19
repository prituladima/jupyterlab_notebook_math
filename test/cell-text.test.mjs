// Copyright (c) 2026 Dmytro Prytula
// SPDX-License-Identifier: MIT

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { deflateSync } from "node:zlib";
import { test } from "node:test";
import { kind } from "../src/kind.js";

const { text } = kind;
const SCENE = 'mode: 2d\nformula: y=x^2';

test("a cell as the IDE plugin writes it", async () => {
  const cell = text.withScene(text.empty, SCENE);
  assert.ok(cell.startsWith(`${text.empty.replace(" -->", "")}\n${SCENE}\n-->\n${kind.picture}\n\n<sub>Use the [JetBrains](https://github.com/prituladima/jetbrains_notebook_math_WYSIWYG) or [JupyterLab](https://github.com/prituladima/jupyterlab_notebook_math) plugin`), cell);
  assert.ok(cell.endsWith("plugin to edit this math. It is free and open source.</sub>"));
  assert.equal(await text.sceneIn(cell), SCENE);
  assert.equal(text.withScene(cell, SCENE), cell);
});

/** The plugin for JetBrains IDEs has the same test with the same cell: both have to write exactly this. */
test("a cell that both plugins write in the same way", async () => {
  const cell = readFileSync(new URL("../web/test/cell.md", import.meta.url), "utf8");
  const scene = await text.sceneIn(cell);
  assert.ok(scene);
  assert.equal(text.withScene(cell, scene), cell);
  assert.equal(text.withScene(text.empty, scene), cell);
});

test("what the user has written after it stays", () => {
  const cell = text.withScene(`${text.empty}\nmine`, SCENE);
  assert.ok(cell.endsWith("</sub>\nmine"));
  assert.ok(text.withScene(cell, SCENE.replace("2", "3")).endsWith("</sub>\nmine"));
  assert.equal(text.withScene(cell, ""), `${text.empty}\nmine`);
});

test("other cells are left alone", async () => {
  for (const other of ["", "# Title", "<!-- a comment -->", text.empty.replace(" -->", "s -->"), text.empty.replace("-->", ""), `x ${text.empty}`]) {
    assert.equal(text.isScene(other), false, other);
    assert.equal(await text.sceneIn(other), null, other);
  }
  assert.equal(await text.sceneIn(`\n ${text.empty}`), "");
  assert.equal(await text.sceneIn(text.empty.replace(" -->", "\nnot a scene\n-->")), null);
});

test("scenes that old versions have packed", async () => {
  const packed = deflateSync('{"old": "Привіт"}').toString("base64").replace(/.{10}/g, "$&\n");
  assert.equal(await text.sceneIn(text.empty.replace(" -->", `\n${packed}\n-->`)), '{"old": "Привіт"}');
});

test("formulas without a graph", () => {
  const cell = text.withScene(text.empty, "mode: none\nformula: x", "$$x$$\n\n# no cell marker");
  assert.ok(cell.includes("-->\n$$x$$\n\n\\# no cell marker\n\n<sub>"));
  assert.ok(!cell.includes(kind.picture));
  assert.ok(text.withScene(cell, "mode: 2d\nformula: x").includes(`-->\n${kind.picture}\n\n<sub>`));
});

test("the line of older versions is replaced", async () => {
  const cell = text.withScene(text.empty, SCENE);
  const old = cell.replace(/<sub>.*/, "<sub>Use the [jetbrains_notebook_math_WYSIWYG](https://github.com/prituladima/jetbrains_notebook_math_WYSIWYG) plugin to edit this math. It is free and open source.</sub>\n\nMy text");
  assert.ok(old.includes("[jetbrains_notebook_math_WYSIWYG]"));
  assert.equal(text.withScene(old, await text.sceneIn(old)), `${cell}\n\nMy text`);
});
