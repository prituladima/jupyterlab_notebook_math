// Copyright (c) 2026 Dmytro Prytula
// SPDX-License-Identifier: MIT

// Bundles src/ and MathLive into the directory given as the argument.
import { build } from "esbuild";
import { cp, mkdir, readFile, readdir, rm, writeFile } from "node:fs/promises";
import { join, relative, sep } from "node:path";

const out = process.argv[2];
if (!out) throw new Error("usage: node build.mjs <output directory>");

await rm(out, { recursive: true, force: true });
await mkdir(out, { recursive: true });

await build({
  entryPoints: { main: "src/main.js" },
  outdir: out,
  bundle: true,
  format: "esm",
  minify: true,
  target: "chrome120",
  conditions: ["production"],
  legalComments: "linked",
  logLevel: "warning",
});
await cp("src/index.html", join(out, "index.html"));
await cp("node_modules/mathlive/mathlive-static.css", join(out, "mathlive-static.css"));
await cp("node_modules/mathlive/fonts", join(out, "fonts"), { recursive: true });

// The licences of what is bundled have to be shipped with it.
let licenses = "Math for Jupyter includes the following software and fonts, under their own licences.\n";
const addLicense = (name, text) => { licenses += `\n${"=".repeat(80)}\n${name}\n\n${text.trim()}\n`; };
const lock = JSON.parse(await readFile("package-lock.json", "utf8"));
for (const [path, { version, dev, optional }] of Object.entries(lock.packages)) {
  if (!path || dev || optional) continue;
  const files = (await readdir(path)).filter((file) => /^(licen[sc]e|copying|notice)([.-](md|txt))?$/i.test(file));
  if (files.length === 0) throw new Error(`${path} has no licence file`);
  for (const file of files) addLicense(`${path.split("node_modules/").pop()} ${version}`, await readFile(join(path, file), "utf8"));
}
for (const file of await readdir("licenses")) addLicense(file.replace(/\.txt$/, ""), await readFile(join("licenses", file), "utf8"));
await writeFile(join(out, "THIRD_PARTY_LICENSES.txt"), licenses);

// Resources inside a jar cannot be listed at run time, so the plugin reads this list.
const files = (await readdir(out, { recursive: true, withFileTypes: true }))
  .filter((entry) => entry.isFile())
  .map((entry) => relative(out, join(entry.parentPath, entry.name)).split(sep).join("/"));
await writeFile(join(out, "files.txt"), files.sort().join("\n") + "\n");
