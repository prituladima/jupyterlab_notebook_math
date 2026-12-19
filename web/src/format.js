// Copyright (c) 2026 Dmytro Prytula
// SPDX-License-Identifier: MIT

// A scene as text, the way it is stored in the notebook: made to be read in a git diff, with a line for everything that can
// change on its own.
//
//   mode: 3d
//   settings: degrees, no grid
//   view 3d: turn=-0.6 tilt=0.5 scale=1 x=-5..5 y=-5..5 z=-1..3 stepx=0.5 log=z       (z is from 10^-1 to 10^3)
//   formula: z=\sin x\cos y
//     color: #d0433b
//     transparent: yes
//   text: The first line
//     | the second line

export class FormatError extends Error {}

const number = (v) => String(Number(v.toPrecision(8)));
const read = (text) => {
  const v = Number(text);
  if (text.trim() === "" || Number.isNaN(v)) throw new FormatError(`Not a number: ${text}`);
  return v;
};
const range = ([min, max]) => `${number(min)}..${number(max)}`;
const readRange = (text) => {
  const parts = text.split("..");
  if (parts.length !== 2) throw new FormatError(`Not a range: ${text}`);
  return parts.map(read);
};
const yes = (v) => v ? "yes" : "no";
const readYes = (text) => {
  if (text !== "yes" && text !== "no") throw new FormatError(`Not yes or no: ${text}`);
  return text === "yes";
};

/** The text is inside of an HTML comment, which must not end early. */
const escape = (text) => text.replace(/&(?=(amp;)*gt;)/g, "&amp;").replaceAll("-->", "--&gt;");
const unescape = (text) => text.replaceAll("--&gt;", "-->").replace(/&amp;(?=(amp;)*gt;)/g, "&");

const SETTINGS = [["degrees", true, "degrees"], ["complex", true, "complex"], ["polar", true, "polar"], ["grid", false, "no grid"], ["axes", false, "no axes"]];

const fields = (view, names) => names.filter((name) => view[name] !== undefined)
  .map((name) => `${name}=${name === "log" ? view.log : Array.isArray(view[name]) ? range(view[name]) : number(view[name])}`).join(" ");
const readFields = (text) => Object.fromEntries(text.split(/\s+/).filter(Boolean).map((field) => {
  const [name, value] = field.split("=");
  if (value === undefined) throw new FormatError(`Not a value: ${field}`);
  if (name === "log") {
    if (!/^[xyz]+$/.test(value)) throw new FormatError(`Not names of axes: ${value}`);
    return [name, value];
  }
  return [name, value.includes("..") ? readRange(value) : read(value)];
}));

/** defaults is an empty scene: what is the same there is left out. */
export function writeScene(scene, defaults) {
  const lines = [`mode: ${scene.mode ?? "new"}`];
  const settings = SETTINGS.filter(([name, value]) => scene[name] === value).map(([, , text]) => text);
  if (settings.length) lines.push(`settings: ${settings.join(", ")}`);
  const namesOfPlane = ["x", "y", "w", "ratio", "aspect", "stepx", "stepy", "log"];
  const plane = fields(scene.view, namesOfPlane);
  if (plane !== fields(defaults.view, namesOfPlane)) lines.push(`view 2d: ${plane}`);
  const names = ["turn", "tilt", "scale", "x", "y", "z", "stepx", "stepy", "stepz", "log"];
  const space = fields(scene.view3, names);
  if (space !== fields(defaults.view3, names)) lines.push(`view 3d: ${space}`);
  // Where one was before is needed at the top only, for the way back.
  if (scene.view3.before && scene.view3.tilt > Math.PI / 2 - 1e-3) lines.push(`view 3d before: ${fields(scene.view3.before, ["turn", "tilt"])}`);
  for (const row of scene.rows) {
    if (row.type === "note") {
      const [first, ...more] = escape(row.text).split("\n");
      lines.push(`text: ${first}`, ...more.map((line) => `  | ${line}`));
      continue;
    }
    lines.push(`formula: ${escape(row.latex.replace(/\s*\n\s*/g, " "))}`);
    if (row.color) lines.push(`  color: ${row.color}`);
    if (row.hidden) lines.push("  hidden: yes");
    if (row.fixed) lines.push("  fixed: yes");
    if (row.playing) lines.push("  playing: yes");
    if (row.seeThrough !== undefined) lines.push(`  transparent: ${yes(row.seeThrough)}`);
    if (row.slider) {
      const { min, max, step } = row.slider;
      lines.push(`  slider: ${range([min, max])}${step ? ` step ${number(step)}` : ""}`);
    }
    for (const [name, limits] of Object.entries(row.ranges ?? {})) lines.push(`  range ${name}: ${range(limits)}`);
  }
  return lines.join("\n");
}

/** Throws a FormatError for text that writeScene cannot have written, such as one with the marks of a merge conflict. */
export function readScene(text, defaults) {
  const scene = { ...structuredClone(defaults), rows: [] };
  let row = null;
  for (const line of text.replaceAll("\r", "").split("\n")) {
    if (line.trim() === "") continue;
    if (line.startsWith("  | ") || line === "  |") {
      if (row?.type !== "note") throw new FormatError(line);
      row.text += `\n${unescape(line.slice(4))}`;
      continue;
    }
    const match = /^( {2})?([a-z][\w ]*): ?(.*)$/.exec(line);
    if (!match) throw new FormatError(line);
    const [, inside, key, value] = match;
    if (!inside) {
      row = null;
      if (key === "mode") scene.mode = value === "new" ? null : ["2d", "3d", "none"].includes(value) ? value : (() => { throw new FormatError(line); })();
      else if (key === "settings") {
        for (const text of value.split(/,\s*/)) {
          const setting = SETTINGS.find(([, , name]) => name === text);
          if (!setting) throw new FormatError(line);
          scene[setting[0]] = setting[1];
        }
      }
      else if (key === "view 2d") scene.view = { ...defaults.view, ...readFields(value) };
      else if (key === "view 3d") scene.view3 = { ...scene.view3, ...readFields(value) };
      else if (key === "view 3d before") scene.view3.before = readFields(value);
      else if (key === "formula") scene.rows.push(row = { type: "math", latex: unescape(value) });
      else if (key === "text") scene.rows.push(row = { type: "note", text: unescape(value) });
      else throw new FormatError(line);
      continue;
    }
    if (row?.type !== "math") throw new FormatError(line);
    if (key === "color") row.color = value;
    else if (key === "hidden") row.hidden = readYes(value);
    else if (key === "fixed") row.fixed = readYes(value);
    else if (key === "playing") row.playing = readYes(value);
    else if (key === "transparent") row.seeThrough = readYes(value);
    else if (key === "slider") {
      const [limits, step] = value.split(" step ");
      const [min, max] = readRange(limits);
      row.slider = { min, max, ...(step ? { step: read(step) } : {}) };
    }
    else if (key.startsWith("range ")) row.ranges = { ...row.ranges, [key.slice(6)]: readRange(value) };
    else throw new FormatError(line);
  }
  return scene;
}
