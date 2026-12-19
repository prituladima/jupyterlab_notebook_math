// Copyright (c) 2026 Dmytro Prytula
// SPDX-License-Identifier: MIT

// Copies web/ from the plugin for JetBrains IDEs, where the page is developed: from GitHub, or from a folder given as the
// argument.
import { execFileSync } from "node:child_process";
import { cpSync, existsSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const REPOSITORY = "https://github.com/prituladima/jetbrains_notebook_math_WYSIWYG";
let from = process.argv[2];
let clone = null;
if (!from) {
  clone = mkdtempSync(join(tmpdir(), "sync-web-"));
  execFileSync("git", ["clone", "--quiet", "--depth", "1", REPOSITORY, clone], { stdio: "inherit" });
  from = join(clone, "web");
}
if (!existsSync(join(from, "src"))) throw new Error(`No web/ of jetbrains_notebook_math_WYSIWYG in ${from}`);
for (const path of ["src", "test", "licenses", "package.json", "package-lock.json", "build.mjs"]) {
  rmSync(`web/${path}`, { recursive: true, force: true });
  if (existsSync(join(from, path))) cpSync(join(from, path), `web/${path}`, { recursive: true });
}
if (clone) rmSync(clone, { recursive: true, force: true });
