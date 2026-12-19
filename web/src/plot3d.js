// Copyright (c) 2026 Dmytro Prytula
// SPDX-License-Identifier: MIT

// Space: surfaces, curves and points in a box that can be turned. This is what there is to draw and where; raster3d.js and
// gpu3d.js draw it. A view is {turn, tilt, x, y, z, scale}: two angles, from where to where the box reaches on every axis,
// and how large the box is on the screen; before is where it was seen from before, see Graph.lookFromTop; and what is in axes.js.
// An item is {color, plots, ranges}, see expression3d in engine.js for the plots.
import { axisTicks, fromPlace, isLog, thin, toPlace } from "./axes.js";
import { Raster, textMask } from "./raster3d.js";

export const DEFAULT_VIEW = { turn: -0.6, tilt: 0.5, x: [-5, 5], y: [-5, 5], z: [-5, 5], scale: 1 };
export const CAMERA = 6;
/** Of see-through surfaces. */
export const OPACITY = 0.5;
const CAP_CELLS = 60;
const SURFACE_CELLS = 110;
const IMPLICIT_CELLS = 52;

// ---- shapes --------------------------------------------------------------------------------------------
// Coordinates in the box are from -1 to 1. A mesh is {position, normal, index, color, inside}: inside, if any, holds a number
// per vertex, and the mesh is cut off where it is below 0. With anywhere it is not cut off at the sides of the box either.

/** Turns numbers of the scene into places in the box and back. */
class Box {
  constructor(view) {
    this.ranges = [view.x, view.y, view.z];
    this.logs = ["x", "y", "z"].map((axis) => isLog(view, axis));
    this.steps = [view.stepx, view.stepy, view.stepz];
  }
  to(axis, v) {
    const [min, max] = this.ranges[axis];
    return (2 * toPlace(v, this.logs[axis]) - min - max) / (max - min);
  }
  from(axis, v) {
    const [min, max] = this.ranges[axis];
    return fromPlace((min + max + v * (max - min)) / 2, this.logs[axis]);
  }
  point([x, y, z]) { return [this.to(0, x), this.to(1, y), this.to(2, z)]; }
  /** f of three numbers of the scene at a place in the box. */
  at(f, p) { return f(this.from(0, p[0]), this.from(1, p[1]), this.from(2, p[2])); }
  /** The lines and numbers of an axis, see axes.js, at places in the box. */
  ticks(axis, step = this.steps[axis]) {
    const [min, max] = this.ranges[axis];
    const { lines, labels, ...more } = axisTicks([min, max], { log: this.logs[axis], step }, 10, 1);
    const inside = (line) => ({ ...line, at: Math.max(-1, Math.min(1, (2 * line.at - min - max) / (max - min))) });
    return { ...more, lines: lines.map(inside), labels: labels.map(inside) };
  }
  key() { return JSON.stringify([this.ranges, this.logs, this.steps]); }
}

const limit = (v) => Math.max(-1e4, Math.min(1e4, v));

function gridMesh(at, columns, rows, color, jumps) {
  const count = (columns + 1) * (rows + 1);
  const position = new Float64Array(3 * count).fill(NaN);
  for (let j = 0, k = 0; j <= rows; j++) {
    for (let i = 0; i <= columns; i++, k++) {
      const p = at(i / columns, j / rows);
      if (Number.isFinite(p[0] + p[1] + p[2])) position.set([limit(p[0]), limit(p[1]), limit(p[2])], 3 * k);
    }
  }
  const normal = new Float64Array(3 * count);
  const ok = (k) => !Number.isNaN(position[3 * k]);
  for (let j = 0, k = 0; j <= rows; j++) {
    for (let i = 0; i <= columns; i++, k++) {
      const along = (step, hasBefore, hasAfter) => {
        const a = hasBefore && ok(k - step) ? k - step : k;
        const b = hasAfter && ok(k + step) ? k + step : k;
        return [0, 1, 2].map((c) => position[3 * b + c] - position[3 * a + c]);
      };
      normal.set(unit(cross(along(1, i > 0, i < columns), along(columns + 1, j > 0, j < rows))), 3 * k);
    }
  }
  const index = [];
  const add = (a, b, c) => {
    if (!ok(a) || !ok(b) || !ok(c)) return;
    if (jumps) {  // from below the box to above it within a cell: a pole, not a wall
      const heights = [a, b, c].map((k) => position[3 * k + jumps.axis]);
      if (Math.min(...heights) < -1.5 && Math.max(...heights) > 1.5) return;
    }
    index.push(a, b, c);
  };
  for (let j = 0; j < rows; j++) {
    for (let i = 0; i < columns; i++) {
      const k = j * (columns + 1) + i;
      add(k, k + 1, k + columns + 2);
      add(k, k + columns + 2, k + columns + 1);
    }
  }
  return { position, normal, index, color };
}

const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const unit = (a) => {
  const length = Math.hypot(...a) || 1;
  return [a[0] / length, a[1] / length, a[2] / length];
};

function surfaceMesh({ axis, f }, box, color, cells = SURFACE_CELLS) {
  const others = [0, 1, 2].filter((c) => c !== axis);
  return gridMesh((s, t) => {
    const a = box.from(others[0], 2 * s - 1);
    const b = box.from(others[1], 2 * t - 1);
    const p = [0, 0, 0];
    p[others[0]] = 2 * s - 1;
    p[others[1]] = 2 * t - 1;
    p[axis] = box.to(axis, f(a, b));
    return p;
  }, cells, cells, color, { axis });
}

function patchMesh({ at }, ranges, box, color) {
  const [[u0, u1], [v0, v1]] = [ranges.u, ranges.v];
  return gridMesh((s, t) => box.point(at(u0 + (u1 - u0) * s, v0 + (v1 - v0) * t)), 120, 120, color);
}

/** Leaves only the part of a mesh where all functions of x, y and z are positive. */
function cutOff(mesh, functions, box) {
  if (functions.length === 0) return mesh;
  mesh.inside = Float64Array.from({ length: mesh.position.length / 3 }, (_, k) => {
    const p = [mesh.position[3 * k], mesh.position[3 * k + 1], mesh.position[3 * k + 2]];
    const smallest = Math.min(...functions.map((f) => box.at(f, p)));
    return Number.isNaN(smallest) ? -1 : limit(smallest);
  });
  return mesh;
}

/** Where all the conditions hold: their surfaces, each cut off by the others, and the sides of the box in between. */
function solidMeshes({ sides, only }, box, color) {
  const conditions = only ? [{ f: only }] : [];
  const cut = (mesh, others) => cutOff(mesh, [...others, ...conditions].map(({ f }) => f), box);
  const meshes = sides.map((side) => cut(side.surface ? surfaceMesh(side.surface, box, color) : implicitMesh(side, box, color), sides.filter((other) => other !== side)));
  for (let axis = 0; axis < 3; axis++) {
    const [a, b] = [0, 1, 2].filter((c) => c !== axis);
    for (const end of [-1, 1]) {
      const cap = gridMesh((s, t) => {
        const p = [0, 0, 0];
        p[axis] = end;
        p[a] = 2 * s - 1;
        p[b] = 2 * t - 1;
        return p;
      }, CAP_CELLS, CAP_CELLS, color);
      meshes.push(cut(cap, sides));
    }
  }
  return meshes;
}

/** f = 0 by marching through tetrahedra, six to a cube. */
function implicitMesh({ f }, box, color) {
  const n = IMPLICIT_CELLS;
  const side = n + 1;
  const coordinate = (i) => (2 * i / n - 1) * 1.0001 + 1.3e-5;  // off the round numbers, where f is often exactly 0
  const g = (p) => box.at(f, p);
  const values = new Float64Array(side ** 3);
  for (let k = 0, m = 0; k < side; k++) for (let j = 0; j < side; j++) for (let i = 0; i < side; i++, m++) values[m] = g([coordinate(i), coordinate(j), coordinate(k)]);

  const position = [];
  const normal = [];
  const index = [];
  const known = new Map();  // the vertex on an edge of the grid
  const vertex = (a, b) => {
    const key = a < b ? a * values.length + b : b * values.length + a;
    if (known.has(key)) return known.get(key);
    const corner = (m) => [coordinate(m % side), coordinate(Math.floor(m / side) % side), coordinate(Math.floor(m / side / side))];
    const [pa, pb] = [corner(a), corner(b)];
    let [s0, v0, s1, v1] = [0, values[a], 1, values[b]];
    const along = (s) => pa.map((v, c) => v + (pb[c] - v) * s);
    let s = 0;
    for (let step = 0; step < 5; step++) {
      s = step % 3 === 2 ? (s0 + s1) / 2 : s0 + (s1 - s0) * v0 / (v0 - v1);
      const v = g(along(s));
      if (v > 0 === v0 > 0) [s0, v0] = [s, v];
      else [s1, v1] = [s, v];
    }
    const p = along(s);
    let result = -1;
    if (Math.abs(g(p)) <= Math.max(Math.abs(values[a]), Math.abs(values[b]))) {  // else f jumps here
      result = position.length / 3;
      position.push(...p);
      const h = 1e-4;
      normal.push(...unit([0, 1, 2].map((c) => g(p.with(c, p[c] + h)) - g(p.with(c, p[c] - h)))));
    }
    known.set(key, result);
    return result;
  };
  const triangle = (a, b, c) => { if (a >= 0 && b >= 0 && c >= 0) index.push(a, b, c); };
  const steps = [[1, side, side * side], [1, side * side, side], [side, 1, side * side], [side, side * side, 1], [side * side, 1, side], [side * side, side, 1]];
  for (let k = 0; k < n; k++) {
    for (let j = 0; j < n; j++) {
      for (let i = 0; i < n; i++) {
        const m = (k * side + j) * side + i;
        for (const [a, b, c] of steps) {
          const corners = [m, m + a, m + a + b, m + a + b + c];
          const up = corners.filter((q) => values[q] > 0);
          const down = corners.filter((q) => values[q] <= 0);
          if (up.length + down.length < 4 || !up.length || !down.length) continue;
          if (up.length === 2) {
            const [p, q, r, s] = [vertex(up[0], down[0]), vertex(up[0], down[1]), vertex(up[1], down[1]), vertex(up[1], down[0])];
            triangle(p, q, r);
            triangle(p, r, s);
          }
          else {
            const [one, three] = up.length === 1 ? [up[0], down] : [down[0], up];
            triangle(vertex(one, three[0]), vertex(one, three[1]), vertex(one, three[2]));
          }
        }
      }
    }
  }
  return { position, normal, index, color };
}

/** From where to where, 0 is a and 1 is b, a line is inside of the box; null when it is outside. */
function clipToBox(a, b) {
  let [from, until] = [0, 1];
  for (let axis = 0; axis < 3; axis++) {
    const step = b[axis] - a[axis];
    if (step === 0) {
      if (Math.abs(a[axis]) > 1) return null;
      continue;
    }
    from = Math.max(from, (-Math.sign(step) - a[axis]) / step);
    until = Math.min(until, (Math.sign(step) - a[axis]) / step);
  }
  return from <= until ? [from, until] : null;
}

/** The part of a line between two places that is in the box, as places in it. */
function segmentPoints(from, to, box) {
  const at = (t) => from.map((v, axis) => v + (to[axis] - v) * t);
  if (box.logs.some(Boolean)) return Array.from({ length: 401 }, (_, i) => box.point(at(i / 400)));  // not straight there
  const [a, b] = [box.point(from), box.point(to)];
  const part = [...a, ...b].every(Number.isFinite) ? clipToBox(a, b) : null;
  return part ? part.map((t) => a.map((v, axis) => v + (b[axis] - v) * t)) : [];
}

/** An arrow, from (0, 0, 0) if it is not said from where, cut off at the sides of the box: a line, and a cone if its end is inside. */
function arrowShapes({ from: start = [0, 0, 0], to }, box, rgb) {
  const [a, b] = [box.point(start).map((v) => Math.max(v, -1e3)), box.point(to)];  // 0 on a logarithmic axis is infinitely far away
  if (!b.every(Number.isFinite)) return {};
  const part = clipToBox(a, b);
  if (!part) return {};
  const [from, until] = part;
  const at = (t) => a.map((v, axis) => v + (b[axis] - v) * t);
  const length = Math.hypot(...b.map((v, axis) => v - a[axis]));
  if (until < 1 || length < 1e-9) return { line: [at(from), at(until)] };
  const along = unit(b.map((v, axis) => v - a[axis]));
  const head = Math.min(0.14, length * 0.5);
  return { line: [at(from), b.map((v, axis) => v - along[axis] * head * 0.8)], mesh: cone(b, along, head, head * 0.34, rgb) };
}

/** The head of an arrow that points along a direction of length 1. */
function cone(tip, along, length, radius, color) {
  const side = unit(cross(along, Math.abs(along[2]) < 0.9 ? [0, 0, 1] : [1, 0, 0]));
  const other = cross(along, side);
  const base = tip.map((v, axis) => v - along[axis] * length);
  const mesh = { position: [], normal: [], index: [], color };
  const count = 24;
  for (let i = 0; i < count; i++) {
    const [sin, cos] = [Math.sin(2 * Math.PI * i / count), Math.cos(2 * Math.PI * i / count)];
    const out = side.map((v, axis) => v * cos + other[axis] * sin);
    const slope = unit(out.map((v, axis) => v + along[axis] * radius / length));
    const rim = base.map((v, axis) => v + out[axis] * radius);
    mesh.position.push(...rim, ...tip, ...rim, ...base);
    mesh.normal.push(...slope, ...slope, ...along, ...along);
    const [k, next] = [4 * i, 4 * ((i + 1) % count)];
    mesh.index.push(k, next, k + 1, k + 2, next + 2, k + 3);
  }
  return mesh;
}

/** Whether the surfaces of an item can be seen through: as the user wants, otherwise only solids. */
export const isSeeThrough = (plots, wanted) => wanted ?? plots.some((plot) => plot.type === "solid");
export const isSurface = (plot) => ["surface", "patch", "implicit3", "solid"].includes(plot.type);

/**
 * Everything about the items that does not depend on the side they are seen from. layers holds {meshes, opacity} for each
 * item that can be seen through.
 */
export function buildScene(items, view) {
  const box = new Box(view);
  const scene = { box, key: box.key(), meshes: [], layers: [], curves: [], points: [] };
  for (const { color, plots, ranges, seeThrough } of items) {
    const rgb = [1, 3, 5].map((i) => parseInt(color.slice(i, i + 2), 16));
    const surfaces = [];
    // A list of many surfaces: each of them a bit coarser.
    const cells = Math.round(Math.max(40, Math.min(SURFACE_CELLS, SURFACE_CELLS * Math.sqrt(12 / plots.length))));
    for (const plot of plots) {
      if (plot.type === "surface") surfaces.push(cutOff(surfaceMesh(plot, box, rgb, cells), plot.only ? [plot.only] : [], box));
      else if (plot.type === "patch") surfaces.push(patchMesh(plot, ranges, box, rgb));
      else if (plot.type === "implicit3") surfaces.push(cutOff(implicitMesh(plot, box, rgb), plot.only ? [plot.only] : [], box));
      else if (plot.type === "solid") surfaces.push(...solidMeshes(plot, box, rgb));
      else if (plot.type === "arrow3") {
        const { line, mesh } = arrowShapes(plot, box, rgb);
        if (line) scene.curves.push({ rgb, points: line, radius: 2.2 });
        if (mesh) scene.meshes.push(mesh);
      }
      else if (plot.type === "path3") {
        const places = plot.points.map((p) => box.point(p));
        scene.curves.push({ rgb, points: places, radius: 1.8 });
        const isCrowded = places.length > 400 * plot.every;
        places.forEach((p, i) => {
          if (i === places.length - 1) scene.points.push({ p, rgb });
          else if (i % plot.every === 0 && !isCrowded) scene.points.push({ p, rgb, radius: 3.6 });
        });
      }
      else if (plot.type === "segment3") scene.curves.push({ rgb, points: segmentPoints(plot.from, plot.to, box), radius: 2.2 });
      else if (plot.type === "points3") for (const p of plot.points) scene.points.push({ p: box.point(p), rgb });
      else if (plot.type === "curve3") {
        const [min, max] = ranges.t;
        const steps = 1200;
        scene.curves.push({ rgb, radius: 1.6, points: Array.from({ length: steps + 1 }, (_, i) => box.point(plot.at(min + (max - min) * i / steps))) });
      }
    }
    if (surfaces.length === 0) continue;
    if (isSeeThrough(plots, seeThrough)) scene.layers.push({ meshes: surfaces, opacity: OPACITY });
    else scene.meshes.push(...surfaces);
  }
  return scene;
}

/** Whether a scene made by buildScene still fits the view. */
export const isFor = (scene, view) => scene.key === new Box(view).key();

// ---- the view ------------------------------------------------------------------------------------------

/** Projects places in the box to [x, y, closeness]: pixels, and 1 / distance. */
export class Camera {
  constructor({ turn, tilt, scale = 1 }, width, height) {
    [this.sinTurn, this.cosTurn, this.sinTilt, this.cosTilt] = [Math.sin(turn), Math.cos(turn), Math.sin(tilt), Math.cos(tilt)];
    this.centerX = width / 2;
    this.centerY = height / 2;
    this.zoom = Math.min(width, height) * 0.255 * CAMERA * scale;
  }
  /** To the right, up, towards the viewer. */
  rotate(x, y, z) {
    const right = x * this.cosTurn - y * this.sinTurn;
    const away = x * this.sinTurn + y * this.cosTurn;
    return [right, z * this.cosTilt + away * this.sinTilt, z * this.sinTilt - away * this.cosTilt];
  }
  project(x, y, z) {
    const [right, up, near] = this.rotate(x, y, z);
    const closeness = 1 / (CAMERA - near);
    return [this.centerX + right * closeness * this.zoom, this.centerY - up * closeness * this.zoom, closeness];
  }
}

const inBox = (p) => Math.abs(p[0]) <= 1.000001 && Math.abs(p[1]) <= 1.000001 && Math.abs(p[2]) <= 1.000001;

/** Parts of a line of places in the box that are inside of it, projected. */
function projectInside(points, camera) {
  const pieces = [[]];
  for (const p of points) {
    if (inBox(p)) pieces.at(-1).push(camera.project(...p));
    else if (pieces.at(-1).length) pieces.push([]);
  }
  return pieces.filter((piece) => piece.length > 1);
}

// ---- texts ---------------------------------------------------------------------------------------------

const FONTS = { number: "500 {}px system-ui, sans-serif", name: "italic {}px serif" };
/** The part of a line of text that the letters are high. */
const LETTERS = 0.8;
const widths = new Map();
let measuring = null;

const setFont = (ctx, font, size) => { ctx.font = FONTS[font].replace("{}", size * LETTERS); };

/** How wide a text is compared to the height of its line. */
export function textWidth(text, font) {
  const key = font + text;
  if (!widths.has(key)) {
    measuring ??= new OffscreenCanvas(1, 1).getContext("2d");
    setFont(measuring, font, 100);
    widths.set(key, measuring.measureText(text).width / 100 + 0.1);
  }
  return widths.get(key);
}

/** A canvas with nothing but the text, size pixels high. */
export function drawText(text, font, size) {
  const canvas = new OffscreenCanvas(Math.ceil(textWidth(text, font) * size) + 2, size);
  const ctx = canvas.getContext("2d");
  setFont(ctx, font, size);
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(text, canvas.width / 2, size * 0.54);
  return canvas;
}

// ---- what to draw --------------------------------------------------------------------------------------

const GRID = [214, 214, 214];
const EDGE = [190, 190, 190];
const AXIS = [70, 70, 70];
const INK = [45, 45, 45];
const NUMBER_SIZE = 0.132;
const UPRIGHT_NUMBER_SIZE = 0.08;
const PLANE = [105, 120, 165];
const PLANE_OPACITY = 0.16;

/** The part of a line between two places that is above the bottom of the box, or null. */
function clipToBottom(a, b) {
  let [from, until] = [0, 1];
  for (const axis of [0, 1]) {
    const step = b[axis] - a[axis];
    if (step === 0) {
      if (Math.abs(a[axis]) > 1) return null;
      continue;
    }
    from = Math.max(from, (-Math.sign(step) - a[axis]) / step);
    until = Math.min(until, (Math.sign(step) - a[axis]) / step);
  }
  if (from >= until) return null;
  return [from, until].map((t) => a.map((v, axis) => v + (b[axis] - v) * t));
}

/** Circles around (0, 0) that are size apart, and lines through it, at the height oz: lists of places in the box. */
function polarLines(box, size, oz) {
  const [[left, right], [bottom, top]] = box.ranges;
  const far = Math.hypot(Math.max(-left, right), Math.max(-bottom, top));
  const near = Math.hypot(Math.max(left, -right, 0), Math.max(bottom, -top, 0));
  const at = (r, angle) => [box.to(0, r * Math.cos(angle)), box.to(1, r * Math.sin(angle)), oz];
  const lines = [];
  for (let i = 0; i < 24; i++) {
    const part = clipToBottom(at(i % 2 ? size : 0, i * Math.PI / 12), at(far, i * Math.PI / 12));
    if (part) lines.push(part);
  }
  const count = 144;
  for (let i = Math.max(1, Math.floor(near / size)); i * size <= far; i++) {
    let piece = null;
    for (let k = 0; k < count; k++) {
      const part = clipToBottom(at(i * size, 2 * Math.PI * k / count), at(i * size, 2 * Math.PI * (k + 1) / count));
      if (part && piece && Math.hypot(part[0][0] - piece.at(-1)[0], part[0][1] - piece.at(-1)[1]) < 1e-9) piece.push(part[1]);
      else if (part) lines.push(piece = part);
      else piece = null;
    }
  }
  return lines;
}

/**
 * What is seen of the scene and of what is around it, in pixels of the screen: {camera, meshes, layers, lines, balls, texts}.
 * A line is {points, radius, rgb} and a text {text, font, corners, rgb} with projected places.
 */
export function compose(width, height, view, scene, { grid = true, axes = true, polar = false } = {}) {
  const { box } = scene;
  const camera = new Camera(view, width, height);
  const unitOfPixel = camera.zoom / 850;  // distances on the screen grow with the graph
  const frame = { width, height, camera, meshes: [...scene.meshes], layers: [...scene.layers], lines: [], balls: [], texts: [] };
  const line = (a, b, radius, rgb) => frame.lines.push({ points: [camera.project(...a), camera.project(...b)], radius, rgb });
  const isPolar = polar && !box.logs[0] && !box.logs[1];
  const ticks = [0, 1, 2].map((axis) => box.ticks(axis));
  if (isPolar) ticks[1] = box.ticks(1, ticks[0].size);  // the numbers on both axes are those of the circles
  // The axes go through 0, or along the side of the box that is the closest to it.
  const origin = box.point([0, 0, 0]).map((v) => Math.max(-1, Math.min(1, v)));
  const [ox, oy, oz] = origin;

  for (const { points, rgb, radius } of scene.curves) for (const piece of projectInside(points, camera)) frame.lines.push({ points: piece, radius, rgb });
  for (const { p, rgb, radius = 6 } of scene.points) if (inBox(p)) frame.balls.push({ p: camera.project(...p), radius, rgb });

  if (grid) {  // on the plane of x and y, which is a faint surface itself
    scene.plane ??= { meshes: [gridMesh((s, t) => [2 * s - 1, 2 * t - 1, oz], 1, 1, PLANE)], opacity: PLANE_OPACITY };
    frame.layers.push(scene.plane);
    // Two lines in the same place would show through each other.
    const isFree = (t, axis) => (!axes || Math.abs(t - axis) > 1e-3) && (Math.abs(t) < 0.999 || Math.abs(oz) < 0.999);
    // The lines between those with numbers are for logarithmic axes only, as they show what kind of axis it is.
    const shown = (axis) => ticks[axis].lines.filter(({ isMajor }) => isMajor || box.logs[axis]);
    if (isPolar) {
      for (const points of scene.polar ??= polarLines(box, ticks[0].size, oz)) {
        if (!axes || points.length > 2 || points[0][0] !== points[1][0] && points[0][1] !== points[1][1]) {
          frame.lines.push({ points: points.map((p) => camera.project(...p)), radius: 0.45, rgb: GRID });
        }
      }
    }
    else {
      for (const { at } of shown(0)) if (isFree(at, ox)) line([at, -1, oz], [at, 1, oz], 0.45, GRID);
      for (const { at } of shown(1)) if (isFree(at, oy)) line([-1, at, oz], [1, at, oz], 0.45, GRID);
    }
    for (const a of [-1, 1]) {
      for (const b of [-1, 1]) {
        // Not where an axis is, for the same reason.
        const isAxis = (u, v) => axes && Math.abs(a - u) < 1e-3 && Math.abs(b - v) < 1e-3;
        if (!isAxis(oy, oz)) line([-1, a, b], [1, a, b], 0.45, EDGE);
        if (!isAxis(ox, oz)) line([a, -1, b], [a, 1, b], 0.45, EDGE);
        if (!isAxis(ox, oy)) line([a, b, -1], [a, b, 1], 0.45, EDGE);
      }
    }
  }
  if (!axes) return frame;

  for (let axis = 0; axis < 3; axis++) {
    line(origin.with(axis, -1), origin.with(axis, 1.12), 0.85, AXIS);
  }
  scene.tips ??= [0, 1, 2].map((axis) => ({ ...cone(origin.with(axis, 1.18), [0, 0, 0].with(axis, 1), 0.1, 0.03, AXIS), anywhere: true }));
  frame.meshes.push(...scene.tips);
  /** Lies on the plane of x and y like print on paper; (x, y) is the middle of its right edge, or of itself. */
  const flat = (text, font, x, y, size, isRight = false) => {
    const half = textWidth(text, font) * size / 2;
    const middle = isRight ? x - half : x;
    const corner = (dx, dy) => camera.project(middle + dx * half, y + dy * size / 2, oz);
    frame.texts.push({ text, font, rgb: INK, corners: [corner(-1, 1), corner(1, 1), corner(1, -1), corner(-1, -1)] });
  };
  /** Always faces the viewer. */
  const upright = (text, font, [x, y, closeness], size, isRight) => {
    const high = size * camera.zoom * closeness;
    const wide = textWidth(text, font) * high;
    const left = isRight ? x - wide : x - wide / 2;
    const corner = (dx, dy) => [left + dx * wide, y + (dy - 0.5) * high, closeness];
    frame.texts.push({ text, font, rgb: INK, corners: [corner(0, 0), corner(1, 0), corner(1, 1), corner(0, 1)] });
  };
  const widest = (axis) => Math.max(...ticks[axis].labels.map(({ text }) => textWidth(text, "number")));

  // Seen along the plane, print on it cannot be read: then its numbers stand upright below the axes.
  const isEdgeOn = Math.abs(camera.sinTilt) < 0.06;
  if (isEdgeOn) {
    for (const axis of [0, 1]) {
      const high = UPRIGHT_NUMBER_SIZE * camera.zoom / CAMERA;
      const wide = Math.abs(camera.project(...origin.with(axis, 1))[0] - camera.project(...origin.with(axis, -1))[0]) / 2;
      for (const { at, text, isZero } of thin(ticks[axis], wide, widest(axis) * high)) {
        if (isZero) continue;
        const p = camera.project(...origin.with(axis, at));
        frame.lines.push({ points: [[p[0], p[1] - 3 * unitOfPixel, p[2]], [p[0], p[1] + 3 * unitOfPixel, p[2]]], radius: 0.7, rgb: AXIS });
        upright(text, "number", [p[0], p[1] + 5 * unitOfPixel + high / 2, p[2]], UPRIGHT_NUMBER_SIZE, false);
      }
      const [end, start] = [camera.project(...origin.with(axis, 1.28)), camera.project(...origin)];
      if (Math.abs(end[0] - start[0]) > 2 * high) upright(["x", "y"][axis], "name", end, 0.15, false);
    }
  }
  else {
    for (const { at } of ticks[0].labels) line([at, oy - 0.02, oz], [at, oy + 0.02, oz], 0.7, AXIS);
    for (const { at, text, isZero } of thin(ticks[0], 1, widest(0) * NUMBER_SIZE * 0.95)) if (!isZero) flat(text, "number", at, oy - 0.03 - NUMBER_SIZE / 2, NUMBER_SIZE);
    for (const { at } of ticks[1].labels) line([ox - 0.02, at, oz], [ox + 0.02, at, oz], 0.7, AXIS);
    for (const { at, text, isZero } of thin(ticks[1], 1, NUMBER_SIZE * 0.95)) if (!isZero) flat(text, "number", ox - 0.03, at, NUMBER_SIZE, true);
    if ([0, 1].every((axis) => ticks[axis].labels.some(({ isZero }) => isZero))) flat("0", "number", ox - 0.03, oy - 0.03 - NUMBER_SIZE / 2, NUMBER_SIZE, true);
    flat("x", "name", 1.3, oy, 0.27);
    flat("y", "name", ox, 1.32, 0.27);
  }
  const tall = Math.abs(camera.project(ox, oy, 1)[1] - camera.project(ox, oy, -1)[1]) / 2;
  for (const { at, text, isZero } of thin(ticks[2], tall, 0.95 * UPRIGHT_NUMBER_SIZE * camera.zoom / CAMERA)) {
    if (isZero) continue;
    const p = camera.project(ox, oy, at);
    frame.lines.push({ points: [[p[0] - 3 * unitOfPixel, p[1], p[2]], [p[0] + 3 * unitOfPixel, p[1], p[2]]], radius: 0.7, rgb: AXIS });
    upright(text, "number", [p[0] - 6 * unitOfPixel, p[1], p[2]], UPRIGHT_NUMBER_SIZE, true);
  }
  upright("z", "name", camera.project(ox, oy, 1.28), 0.15, false);
  return frame;
}

/** The last few that were used, by their size: while a graph turns there is one size, and a finer one when it stops. */
const rasters = new Map();

function rasterOf(width, height) {
  const key = `${width} ${height}`;
  const found = rasters.get(key) ?? { raster: new Raster(width, height), canvas: new OffscreenCanvas(width, height) };
  rasters.delete(key);
  rasters.set(key, found);
  if (rasters.size > 2) rasters.delete(rasters.keys().next().value);
  found.raster.clear();
  return found;
}

/** Draws with the processor. quality is the number of pixels calculated for a pixel of ctx's units, per side. */
export function drawSpace(ctx, width, height, view, scene, options, quality = 2, isMoving = false) {
  const [w, h] = [Math.max(1, Math.round(width * quality)), Math.max(1, Math.round(height * quality))];
  const frame = compose(w, h, view, scene, options);
  const { raster, canvas } = rasterOf(w, h);
  raster.isDark = !!options?.isDark;
  for (const mesh of frame.meshes) raster.mesh(mesh, frame.camera);
  for (const { points, radius, rgb } of frame.lines) raster.line(points, radius * quality, rgb);
  for (const { p, radius, rgb } of frame.balls) raster.ball(p, radius * quality, rgb);
  for (const { text, font, corners, rgb } of frame.texts) {
    raster.text(corners, textMask(text, font, Math.hypot(corners[0][0] - corners[3][0], corners[0][1] - corners[3][1])), rgb);
  }
  if (frame.layers.length) raster.layers(frame.layers, frame.camera);
  canvas.getContext("2d").putImageData(raster.image, 0, 0);
  ctx.imageSmoothingQuality = isMoving ? "low" : "high";
  ctx.drawImage(canvas, 0, 0, width, height);
}
