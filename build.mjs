// Copyright (c) 2026 Dmytro Prytula
// SPDX-License-Identifier: MIT

// Builds the extension into the Python package: the code for JupyterLab, and the page of web/ beside it. Needs Node.js, and
// a Python environment with JupyterLab in the PATH.
import { execFileSync } from "node:child_process";
import { cpSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";

const { name, jupyterlab } = JSON.parse(readFileSync("package.json", "utf8"));
const out = resolve(jupyterlab.outputDir);
const run = (command, args, cwd = ".") => execFileSync(command, args, { cwd, stdio: "inherit", shell: process.platform === "win32" });

rmSync(out, { recursive: true, force: true });
run("jupyter", ["labextension", "build", "."]);

run("npm", ["ci", "--no-audit", "--no-fund"], "web");
run("node", ["build.mjs", `${out}/page`], "web");
rmSync(`${out}/page/files.txt`);  // for the IDE only
cpSync("src/bridge.js", `${out}/page/bridge.js`);
writeFileSync(`${out}/install.json`, JSON.stringify({
  packageManager: "python",
  packageName: name,
  uninstallInstructions: `Use your Python package manager (pip, conda, ...) to uninstall the package ${name}`,
}, null, 2) + "\n");
