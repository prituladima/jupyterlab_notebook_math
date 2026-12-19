// Copyright (c) 2026 Dmytro Prytula
// SPDX-License-Identifier: MIT

// Copies web/ from the plugin for JetBrains IDEs, jetbrains_notebook_math_WYSIWYG: the page is developed there.
import { cpSync, existsSync, rmSync } from "node:fs";

const from = process.argv[2] ?? "../jetbrains_notebook_math_WYSIWYG/web";
if (!existsSync(from)) throw new Error(`usage: npm run sync-web -- <path of web/ in jetbrains_notebook_math_WYSIWYG>; not found: ${from}`);
for (const path of ["src", "test", "licenses", "package.json", "package-lock.json", "build.mjs"]) {
  rmSync(`web/${path}`, { recursive: true, force: true });
  if (existsSync(`${from}/${path}`)) cpSync(`${from}/${path}`, `web/${path}`, { recursive: true });
}
