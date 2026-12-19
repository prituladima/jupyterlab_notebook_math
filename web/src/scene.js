// Copyright (c) 2026 Dmytro Prytula
// SPDX-License-Identifier: MIT

// A scene is what a Math cell stores:
//   {mode: "2d"|"3d"|"none"|null, rows, view, view3, degrees, complex, polar, grid, axes}; mode is null until the
// user has chosen, and polar is for the lines of the grid
// A row is {type: "math", latex, color, hidden, slider: {min, max, step}, fixed, ranges: {t: [min, max], ...}}; fixed is for
// a number that has no slider, playing for one whose slider moves on its own, seeThrough for surfaces, where undefined leaves it to the kind of surface,
// or {type: "note", text}.
import { analyze } from "./engine.js";
import { DEFAULT_VIEW as DEFAULT_PLANE } from "./plot2d.js";
import { DEFAULT_VIEW as DEFAULT_SPACE } from "./plot3d.js";
import { readScene, writeScene } from "./format.js";
import { portableLatex } from "./latex.js";

export { portableLatex };

export const COLORS = ["#d0433b", "#2f6fb7", "#2e8b57", "#7048b0", "#e0761a", "#333333"];

export const emptyScene = () => ({ mode: null, rows: [], view: DEFAULT_PLANE, view3: DEFAULT_SPACE, degrees: false, complex: false, polar: false, grid: true, axes: true });

/** "xx" was a times sign until 0.7, also where only a letter makes sense: e^{-×^2}. */
const withoutStrayTimes = (latex) => latex.replace(/(^|[-+=({,^<>]|\\left\(|\\(?:cdot|times)(?![a-zA-Z]))(\s*)\\times(?![a-zA-Z])/g, "$1$2x");
/** ||v|| was typed as two empty pairs of bars until 0.7. */
const withNorms = (latex) => latex.replace(/\\left\|\\right\|(.+?)\\left\|\\right\|/g, "\\left\\Vert $1\\right\\Vert");
const repaired = (scene) => ({ ...scene, rows: scene.rows.map((row) => row.latex ? { ...row, latex: withNorms(withoutStrayTimes(row.latex)) } : row) });

/** The text of a scene in the notebook, see format.js. */
export const storeScene = (scene) => writeScene(scene, emptyScene());

/** Reads what storeScene has written, or the JSON of the versions before 0.5. */
export function parseScene(text) {
  if (text && !text.startsWith("{")) return repaired(readScene(text, emptyScene()));
  const scene = { ...emptyScene(), ...(text ? JSON.parse(text) : {}) };
  const { size, ...view } = scene.view3;
  if (size) scene.view3 = { ...view, x: [-size, size], y: [-size, size], z: [-size, size] };  // saved by version 0.1
  const { top } = scene.view3.before ?? {};  // until 0.4 there was one for each side
  if (top || scene.view3.before?.side) scene.view3 = { ...scene.view3, before: top };
  return repaired(scene);
}

export const isEmpty = (scene) => !scene.rows.some((row) => (row.type === "note" ? row.text : row.latex)?.trim());

/** Full turns for θ, and from 0 to 1 for t, u and v. */
export function rangeOf(row, name, scene) {
  return row.ranges?.[name] ?? (name === "theta" ? [0, scene.degrees ? 4320 : 12 * Math.PI] : [0, 1]);
}

/** The results of all rows, and the items to draw, see plot2d.js and plot3d.js. */
export function evaluateScene(scene, selected = -1) {
  const results = scene.mode ? analyze(scene) : [];
  const items = [];
  results.forEach((result, i) => {
    const row = scene.rows[i];
    if (!result.plots.length || row.hidden) return;
    const ranges = Object.fromEntries((result.ranges ?? []).map((name) => [name, rangeOf(row, name, scene)]));
    items.push({ row: i, color: row.color ?? COLORS[0], plots: result.plots, ranges, selected: i === selected, seeThrough: row.seeThrough });
  });
  return { results, items };
}

/** From where to where a slider goes; value is where it is. */
export function sliderRange(row, value) {
  const { min = Math.min(-10, value), max = Math.max(10, value), step = 0 } = row.slider ?? {};
  return { min: Math.min(min, value), max: Math.max(max, value), step };
}

/** "a=1" with another number, which has as many digits as are useful for that slider. */
export function withNumber(row, v) {
  const { min, max } = sliderRange(row, v);
  const digits = Math.max(0, 2 - Math.floor(Math.log10(max - min)) + 1);
  return row.latex.slice(0, row.latex.indexOf("=") + 1) + String(Number(v.toFixed(Math.min(15, digits))));
}

/** How long a playing slider takes to the other end and back. */
export const PLAY_MS = 8000;

/** The sliders that are playing: {row, min, max, phase}; phase is 0 at the lower end, 1/2 at the upper one and 1 at the lower one again. */
export function phasesOf(scene) {
  if (!scene.rows.some((row) => row.playing)) return [];
  const { results } = evaluateScene(scene);
  return scene.rows.flatMap((row, i) => {
    const value = results[i]?.slider;
    if (!row.playing || value === undefined) return [];
    const { min, max } = sliderRange(row, value);
    return max > min ? [{ row: i, min, max, phase: (value - min) / (max - min) / 2 }] : [];
  });
}

/** The scene at a time from 0 to 1 after its sliders were started together. */
export function sceneAt(scene, phases, time) {
  const rows = [...scene.rows];
  for (const { row, min, max, phase } of phases) {
    const at = (phase + time) % 1;
    const way = Math.min(at, 1 - at) * 2;
    rows[row] = { ...rows[row], latex: withNumber(rows[row], min + (max - min) * Math.round(way * 1e6) / 1e6) };
  }
  return { ...scene, rows };
}

/**
 * Everything as LaTeX to paste into a document with amsmath and amssymb. Values are included where the formula asks for them
 * with an equals sign at its end.
 */
export function documentLatex(scene, results) {
  return scene.rows.map((row, i) => {
    if (row.type === "note") return escapeText(row.text.trim());
    const latex = rowLatex(row, results[i]);
    return latex && `\\[\n${latex}\n\\]`;
  }).filter(Boolean).join("\n");
}

export function rowLatex(row, result) {
  const latex = portableLatex(row.latex);
  return latex && result?.value && /=$/.test(latex) ? latex + portableLatex(result.value) : latex;
}

const TEXT = { "\\": "\\textbackslash{}", "^": "\\textasciicircum{}", "~": "\\textasciitilde{}" };
const escapeText = (text) => text.replace(/[\\^~&%$#_{}]/g, (c) => TEXT[c] ?? `\\${c}`);

/** What other notebook viewers show for a scene without a graph: formulas they typeset themselves. Null for the picture, of a graph or an animation. */
export function markdownOf(scene, results) {
  if (scene.mode !== "none" || phasesOf(scene).length) return null;
  return scene.rows.map((row, i) => {
    if (row.type === "note") return row.text.trim().replace(/([\\`*_[\]<>$#])/g, "\\$1").replace(/\n/g, "  \n");
    const latex = row.latex.trim();
    return latex && `$$${portableLatex(latex)}${valueSuffix(row, results[i])}$$`;
  }).filter(Boolean).join("\n\n");
}

/** " = 5" after a formula that has a value. */
export function valueSuffix(row, result) {
  if (!result?.value) return "";
  if (result.found) return `\\quad ${result.value}`;
  return /=\s*(\\placeholder\{[^}]*\})?\s*$/.test(row.latex) ? result.value : `=${result.value}`;
}
