// Copyright (c) 2026 Dmytro Prytula
// SPDX-License-Identifier: MIT

// The plane: grid, curves, regions and points. A view is {x, y, w, ratio}: the point in the middle, the units from the left
// edge to the right one, and how much taller a unit of y is than a unit of x; and what is in axes.js.
// An item is {color, plots, ranges}, see compile2d in engine.js for the plots.

import { axisTicks, fromPlace, isLog, piLabel, thin, toPlace } from "./axes.js";

export const DEFAULT_VIEW = { x: 0, y: 0, w: 20, ratio: 1 };
const LINE_WIDTH = 2.5;
const FONT = "12px system-ui, sans-serif";

export class Frame {
  constructor(view, width, height) {
    this.view = view;
    this.width = width;
    this.height = height;
    this.logX = isLog(view, "x");
    this.logY = isLog(view, "y");
    this.sx = width / view.w;
    this.sy = this.sx * view.ratio;
    /** The places at the edges; for logarithmic axes they are not the numbers there, see axes.js. */
    this.placesX = [view.x - view.w / 2, view.x + view.w / 2];
    this.placesY = [view.y - height / 2 / this.sy, view.y + height / 2 / this.sy];
    this.left = this.x(0);
    this.right = this.x(width);
    this.bottom = this.y(height);
    this.top = this.y(0);
  }
  px(x) { return (toPlace(x, this.logX) - this.placesX[0]) * this.sx; }
  py(y) { return (this.placesY[1] - toPlace(y, this.logY)) * this.sy; }
  x(px) { return fromPlace(this.placesX[0] + px / this.sx, this.logX); }
  y(py) { return fromPlace(this.placesY[1] - py / this.sy, this.logY); }
  /** How much a pixel is at a number. */
  pixelX(x) { return (this.logX ? Math.abs(x) * Math.LN10 : 1) / this.sx; }
  pixelY(y) { return (this.logY ? Math.abs(y) * Math.LN10 : 1) / this.sy; }
}

const MINOR = "#ececec";
const MAJOR = "#c4c4c4";

/** Circles around (0, 0) that are step apart, and lines through it. */
function drawPolarGrid(ctx, frame, step, degrees) {
  const { width, height } = frame;
  const [x0, y0] = [frame.px(0), frame.py(0)];
  const { left, right, bottom, top } = frame;
  const near = Math.hypot(Math.max(left, -right, 0), Math.max(bottom, -top, 0));
  const far = Math.hypot(Math.max(-left, right), Math.max(-bottom, top));
  ctx.lineWidth = 1;
  const line = (angle, from) => {
    const [cos, sin] = [Math.cos(angle), Math.sin(angle)];
    ctx.moveTo(x0 + from * cos * frame.sx, y0 - from * sin * frame.sy);
    ctx.lineTo(x0 + far * cos * frame.sx, y0 - far * sin * frame.sy);
  };
  for (const isMajor of [false, true]) {
    ctx.strokeStyle = isMajor ? MAJOR : MINOR;
    ctx.beginPath();
    for (let i = Math.max(1, Math.floor(near / step * 2)); i * step / 2 <= far; i++) {
      if (i % 2 === 0 !== isMajor) continue;
      const r = i * step / 2;
      ctx.moveTo(x0 + r * frame.sx, y0);
      ctx.ellipse(x0, y0, r * frame.sx, r * frame.sy, 0, 0, 2 * Math.PI);
    }
    for (let i = 0; i < 24; i++) if (i % 2 === 0 === isMajor) line(i * Math.PI / 12, isMajor ? 0 : step);
    ctx.stroke();
  }
  if (x0 < 60 || x0 > width - 60 || y0 < 60 || y0 > height - 60) return null;
  return () => {  // the angles, at the edge
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    for (let i = 1; i < 12; i++) {
      if (i % 3 === 0) continue;
      const [dx, dy] = [Math.cos(i * Math.PI / 6) * frame.sx, -Math.sin(i * Math.PI / 6) * frame.sy];
      const t = Math.min(((dx > 0 ? width - 24 : 24) - x0) / dx, ((dy > 0 ? height - 14 : 14) - y0) / dy);
      write(ctx, degrees ? `${30 * i}°` : piLabel(i, 6), x0 + t * dx, y0 + t * dy, true);
    }
  };
}

function write(ctx, text, x, y, isDim) {
  ctx.font = FONT;
  ctx.lineJoin = "round";
  ctx.lineWidth = 4;
  ctx.strokeStyle = "#fff";
  ctx.strokeText(text, x, y);
  ctx.fillStyle = isDim ? "#888" : "#222";
  ctx.fillText(text, x, y);
}

function drawGrid(ctx, frame, { grid = true, axes = true, polar = false, degrees = false }) {
  const { width, height, view, logX, logY } = frame;
  const isPolar = polar && !logX && !logY;
  const ticksX = axisTicks(frame.placesX, { log: logX, step: view.stepx }, width, 85);
  // The numbers on both axes are those of the circles.
  const ticksY = axisTicks(frame.placesY, { log: logY, step: isPolar ? ticksX.size : view.stepy }, height, 85);
  const crisp = (v) => Math.round(v) + 0.5;
  const toX = (at) => (at - frame.placesX[0]) * frame.sx;
  const toY = (at) => (frame.placesY[1] - at) * frame.sy;
  let drawAngles = null;
  if (grid && isPolar) drawAngles = drawPolarGrid(ctx, frame, ticksX.size, degrees);
  else if (grid) {
    for (const isMajor of [false, true]) {
      ctx.strokeStyle = isMajor ? MAJOR : MINOR;
      ctx.lineWidth = 1;
      ctx.beginPath();
      for (const line of ticksX.lines) if (line.isMajor === isMajor) { ctx.moveTo(crisp(toX(line.at)), 0); ctx.lineTo(crisp(toX(line.at)), height); }
      for (const line of ticksY.lines) if (line.isMajor === isMajor) { ctx.moveTo(0, crisp(toY(line.at))); ctx.lineTo(width, crisp(toY(line.at))); }
      ctx.stroke();
    }
  }
  if (!axes) return;
  // There is no 0 on a logarithmic axis: then the other axis is at the edge.
  const x0 = logX ? 0.75 : crisp(frame.px(0));
  const y0 = logY ? height - 0.75 : crisp(frame.py(0));
  ctx.strokeStyle = "#222";
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(x0, 0); ctx.lineTo(x0, height);
  ctx.moveTo(0, y0); ctx.lineTo(width, y0);
  ctx.stroke();

  ctx.fillStyle = "#222";  // the tips, at the positive ends
  ctx.beginPath();
  if (y0 > 0 && y0 < height) {
    ctx.moveTo(width, y0);
    ctx.lineTo(width - 11, y0 - 4.5);
    ctx.lineTo(width - 11, y0 + 4.5);
    ctx.closePath();
  }
  if (x0 > 0 && x0 < width) {
    ctx.moveTo(x0, 0);
    ctx.lineTo(x0 - 4.5, 11);
    ctx.lineTo(x0 + 4.5, 11);
    ctx.closePath();
  }
  ctx.fill();

  drawAngles?.();
  // Labels stay at the edge when their axis is out of view.
  ctx.font = FONT;
  const widthOf = (text) => ctx.measureText(text).width;
  const labelY = Math.max(4, Math.min(height - 18, y0 + 5));
  ctx.textAlign = "center";
  ctx.textBaseline = "top";
  const widest = Math.max(0, ...ticksX.labels.map(({ text }) => widthOf(text)));
  for (const { at, text, isZero } of thin(ticksX, frame.sx, widest + 10)) {
    const half = widthOf(text) / 2 + 3;
    if (!isZero && toX(at) > half && toX(at) < width - half - 8) write(ctx, text, toX(at), labelY, !logY && labelY !== y0 + 5);
  }
  ctx.textBaseline = "middle";
  ctx.textAlign = "right";
  for (const { at, text, isZero } of thin(ticksY, frame.sy, 18)) {
    if (isZero || toY(at) < 16 || toY(at) > height - (logY ? 26 : 8)) continue;
    const right = Math.max(widthOf(text) + 6, Math.min(width - 6, x0 - 6));
    write(ctx, text, right, toY(at), !logX && right !== x0 - 6);
  }
  if (!logX && !logY && x0 > 0 && x0 < width && y0 > 0 && y0 < height) {
    ctx.textBaseline = "top";
    write(ctx, "0", x0 - 6, y0 + 5);
  }
}

// ---- curves --------------------------------------------------------------------------------------------

/**
 * The points of y = f(x) in pixels, as a list of connected pieces [[px, py], ...]: cut where f is undefined or jumps.
 * Swapped, it is x = f(y).
 */
export function sampleFunction(f, frame, swapped = false) {
  const length = swapped ? frame.height : frame.width;
  const span = swapped ? frame.width : frame.height;
  const at = swapped ? (s) => frame.px(f(frame.y(s))) : (s) => frame.py(f(frame.x(s)));
  const pieces = [];
  let piece = [];
  const far = 20 * span;
  const add = (s, v) => piece.push(swapped ? [clamp(v, far), s] : [s, clamp(v, far)]);
  const cut = () => {
    if (piece.length > 1) pieces.push(piece);
    piece = [];
  };
  const outside = (v) => v < 0 ? -1 : v > span ? 1 : 0;

  const between = (s0, v0, s1, v1, depth) => {
    const ok0 = Number.isFinite(v0);
    const ok1 = Number.isFinite(v1);
    if (!ok0 && !ok1) return;
    if (ok0 && ok1 && (Math.abs(v1 - v0) < 6 || outside(v0) !== 0 && outside(v0) === outside(v1) && depth > 4)) {
      add(s1, v1);
      return;
    }
    if (depth >= 24 || s1 - s0 < 1e-7) {  // the end of the domain, or a jump
      if (ok0 && ok1 && Math.abs(v1 - v0) < 6) add(s1, v1);
      else {
        cut();
        if (ok1) add(s1, v1);
      }
      return;
    }
    const middle = (s0 + s1) / 2;
    const v = at(middle);
    between(s0, v0, middle, v, depth + 1);
    between(middle, v, s1, v1, depth + 1);
  };

  let s0 = -1;
  let v0 = at(s0);
  if (Number.isFinite(v0)) add(s0, v0);
  for (let s = -0.5; s <= length + 1; s += 0.5) {
    const v = at(s);
    // Nearly vertical but smooth parts need more points; a straight one does not.
    if (Number.isFinite(v) && Number.isFinite(v0) && Math.abs(v - v0) < 6) add(s, v);
    else between(s0, v0, s, v, 0);
    [s0, v0] = [s, v];
  }
  cut();
  return pieces;
}

const clamp = (v, far) => Math.max(-far, Math.min(far, v));

/** The points of a curve (x(t), y(t)) in pixels, as connected pieces. */
export function sampleCurve(x, y, [min, max], frame) {
  if (!(max > min) || !Number.isFinite(max - min)) return [];
  const pieces = [];
  let piece = [];
  const far = 20 * Math.max(frame.width, frame.height);
  const at = (t) => [frame.px(x(t)), frame.py(y(t))];
  const ok = (p) => Number.isFinite(p[0]) && Number.isFinite(p[1]);
  const add = (p) => piece.push([clamp(p[0], far), clamp(p[1], far)]);
  const cut = () => {
    if (piece.length > 1) pieces.push(piece);
    piece = [];
  };
  const isOut = (a, b) => Math.max(a[0], b[0]) < 0 || Math.min(a[0], b[0]) > frame.width || Math.max(a[1], b[1]) < 0 || Math.min(a[1], b[1]) > frame.height;
  let budget = 60_000;
  const between = (t0, p0, t1, p1, depth) => {
    budget--;
    if (!ok(p0) && !ok(p1)) return;
    if (ok(p0) && ok(p1)) {
      const distance = Math.hypot(p1[0] - p0[0], p1[1] - p0[1]);
      if (distance < 3 || budget < 0 || isOut(p0, p1) && depth > 2) return add(p1);
    }
    if (depth >= 18) {
      cut();
      if (ok(p1)) add(p1);
      return;
    }
    const t = (t0 + t1) / 2;
    const p = at(t);
    between(t0, p0, t, p, depth + 1);
    between(t, p, t1, p1, depth + 1);
  };
  const steps = 1500;
  let t0 = min;
  let p0 = at(t0);
  if (ok(p0)) add(p0);
  for (let i = 1; i <= steps; i++) {
    const t = min + (max - min) * i / steps;
    const p = at(t);
    between(t0, p0, t, p, 0);
    [t0, p0] = [t, p];
  }
  cut();
  return pieces;
}

/** The line where f(x, y) = 0 in pixels, as separate segments [[x0, y0, x1, y1], ...]. */
export function contour(f, frame, cell = 3) {
  const columns = Math.ceil(frame.width / cell) + 1;
  const rows = Math.ceil(frame.height / cell) + 1;
  const values = new Float64Array(columns * rows);
  for (let j = 0; j < rows; j++) {
    const y = frame.y(j * cell);
    for (let i = 0; i < columns; i++) values[j * columns + i] = f(frame.x(i * cell), y);
  }
  const at = (px, py) => f(frame.x(px), frame.y(py));
  /** Where f changes its sign between two corners; null for a jump, such as that of tan. */
  const crossing = (ax, ay, a, bx, by, b) => {
    if (a === 0) return [ax, ay];
    if (b === 0) return [bx, by];
    let [s0, v0, s1, v1] = [0, a, 1, b];
    const size = Math.max(Math.abs(a), Math.abs(b));
    for (let n = 0; n < 12; n++) {
      const s = n % 3 === 2 ? (s0 + s1) / 2 : s0 + (s1 - s0) * v0 / (v0 - v1);
      const v = at(ax + (bx - ax) * s, ay + (by - ay) * s);
      if (!Number.isFinite(v)) return null;
      if (Math.abs(v) < 1e-4 * size) return [ax + (bx - ax) * s, ay + (by - ay) * s];
      if (v > 0 === v0 > 0) [s0, v0] = [s, v];
      else [s1, v1] = [s, v];
    }
    if (Math.max(Math.abs(v0), Math.abs(v1)) > size) return null;
    const s = (s0 + s1) / 2;
    return [ax + (bx - ax) * s, ay + (by - ay) * s];
  };
  const segments = [];
  for (let j = 0; j + 1 < rows; j++) {
    for (let i = 0; i + 1 < columns; i++) {
      const k = j * columns + i;
      const [a, b, c, d] = [values[k], values[k + 1], values[k + columns + 1], values[k + columns]];
      if (a > 0 && b > 0 && c > 0 && d > 0 || a < 0 && b < 0 && c < 0 && d < 0) continue;
      if (!Number.isFinite(a + b + c + d)) continue;
      const [x0, y0, x1, y1] = [i * cell, j * cell, (i + 1) * cell, (j + 1) * cell];
      const points = [];
      const edge = (...args) => {
        if (args[2] > 0 === args[5] > 0) return;
        const p = crossing(...args);
        if (p) points.push(p);
      };
      edge(x0, y0, a, x1, y0, b);
      edge(x1, y0, b, x1, y1, c);
      edge(x1, y1, c, x0, y1, d);
      edge(x0, y1, d, x0, y0, a);
      if (points.length === 4 && a > 0 !== f(frame.x((x0 + x1) / 2), frame.y((y0 + y1) / 2)) > 0) points.push(points.shift());
      for (let n = 0; n + 1 < points.length; n += 2) segments.push([...points[n], ...points[n + 1]]);
    }
  }
  return segments;
}

function shade(ctx, test, color, frame) {
  const cell = 2;
  const width = Math.ceil(frame.width / cell);
  const height = Math.ceil(frame.height / cell);
  const canvas = new OffscreenCanvas(width, height);
  const inner = canvas.getContext("2d");
  inner.fillStyle = color;
  for (let j = 0; j < height; j++) {
    const y = frame.y((j + 0.5) * cell);
    let start = -1;
    for (let i = 0; i <= width; i++) {
      const inside = i < width && test(frame.x((i + 0.5) * cell), y);
      if (inside && start < 0) start = i;
      else if (!inside && start >= 0) {
        inner.fillRect(start, j, i - start, 1);
        start = -1;
      }
    }
  }
  ctx.globalAlpha = 0.25;
  ctx.drawImage(canvas, 0, 0, width * cell, height * cell);
  ctx.globalAlpha = 1;
}

export function dot(ctx, px, py, color, radius = 5) {
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.arc(px, py, radius, 0, 2 * Math.PI);
  ctx.fill();
}

/** An arrow between two places in pixels. */
function arrow(ctx, [x0, y0], [x1, y1], color) {
  const length = Math.hypot(x1 - x0, y1 - y0);
  if (!(length > 0.5)) return dot(ctx, x1, y1, color, 3);
  const [ux, uy] = [(x1 - x0) / length, (y1 - y0) / length];
  const head = Math.min(13, length * 0.6);
  ctx.beginPath();
  ctx.moveTo(x0, y0);
  ctx.lineTo(x1 - ux * head * 0.8, y1 - uy * head * 0.8);
  ctx.stroke();
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.moveTo(x1, y1);
  ctx.lineTo(x1 - ux * head - uy * head * 0.42, y1 - uy * head + ux * head * 0.42);
  ctx.lineTo(x1 - ux * head + uy * head * 0.42, y1 - uy * head - ux * head * 0.42);
  ctx.fill();
}

/**
 * Leaves out the points that are closer than a small part of a pixel to the line through the others: a stroke made of
 * thousands of tiny pieces has uneven edges. Ramer-Douglas-Peucker, without recursion.
 */
export function simplify(points, tolerance = 0.04) {
  if (points.length < 3) return points;
  const keep = new Uint8Array(points.length);
  keep[0] = keep[points.length - 1] = 1;
  const parts = [[0, points.length - 1]];
  while (parts.length) {
    const [from, to] = parts.pop();
    const [ax, ay] = points[from];
    const [dx, dy] = [points[to][0] - ax, points[to][1] - ay];
    const square = dx * dx + dy * dy;
    let farthest = tolerance * tolerance;
    let at = -1;
    for (let i = from + 1; i < to; i++) {
      const [x, y] = [points[i][0] - ax, points[i][1] - ay];
      const t = square ? Math.max(0, Math.min(1, (x * dx + y * dy) / square)) : 0;
      const distance = (x - t * dx) ** 2 + (y - t * dy) ** 2;
      if (distance > farthest) [farthest, at] = [distance, i];
    }
    if (at < 0) continue;
    keep[at] = 1;
    if (at - from > 1) parts.push([from, at]);
    if (to - at > 1) parts.push([at, to]);
  }
  return points.filter((_, i) => keep[i]);
}

/** Joins segments that share their ends, [[x0, y0, x1, y1], ...], to lines [[x, y], ...]. */
export function joinSegments(segments) {
  const key = (x, y) => `${Math.round(x * 64)},${Math.round(y * 64)}`;
  const ends = new Map();
  segments.forEach(([x0, y0, x1, y1], i) => {
    for (const k of [key(x0, y0), key(x1, y1)]) {
      if (ends.has(k)) ends.get(k).push(i);
      else ends.set(k, [i]);
    }
  });
  const used = new Uint8Array(segments.length);
  const follow = (line) => {
    for (;;) {
      const k = key(...line.at(-1));
      const next = ends.get(k).find((i) => !used[i]);
      if (next === undefined) return;
      used[next] = 1;
      const [x0, y0, x1, y1] = segments[next];
      line.push(key(x0, y0) === k ? [x1, y1] : [x0, y0]);
    }
  };
  const lines = [];
  for (let i = 0; i < segments.length; i++) {
    if (used[i]) continue;
    used[i] = 1;
    const [x0, y0, x1, y1] = segments[i];
    const line = [[x0, y0], [x1, y1]];
    follow(line);
    line.reverse();
    follow(line);
    lines.push(line);
  }
  return lines;
}

function strokePieces(ctx, pieces) {
  ctx.beginPath();
  for (const piece of pieces) {
    const points = simplify(piece);
    ctx.moveTo(points[0][0], points[0][1]);
    for (let i = 1; i < points.length; i++) ctx.lineTo(points[i][0], points[i][1]);
    const [first, last] = [points[0], points.at(-1)];
    if (points.length > 2 && Math.hypot(first[0] - last[0], first[1] - last[1]) < 0.05) ctx.closePath();
  }
  ctx.stroke();
}

function strokeSegments(ctx, segments, dashed) {
  if (dashed) ctx.setLineDash([8, 7]);
  strokePieces(ctx, joinSegments(segments));
  ctx.setLineDash([]);
}

/** Whether a region is on one side of a piece of line: conditions may end it before its border line does. */
function isBorder(test, [x0, y0, x1, y1], frame) {
  const length = Math.hypot(x1 - x0, y1 - y0) || 1;
  const [nx, ny] = [-(y1 - y0) / length * 1.5, (x1 - x0) / length * 1.5];
  const [x, y] = [(x0 + x1) / 2, (y0 + y1) / 2];
  return test(frame.x(x + nx), frame.y(y + ny)) || test(frame.x(x - nx), frame.y(y - ny));
}

/** The color of v in a heatmap: white for 0, the color of the formula for the largest number, and the opposite one for negative ones. */
function heatColor(v, largest, [r, g, b]) {
  const strength = largest ? Math.min(1, Math.abs(v) / largest) : 0;
  const full = v >= 0 ? [r, g, b] : r > b ? [47, 111, 183] : [208, 67, 59];
  return full.map((c) => Math.round(255 + (c - 255) * strength));
}

/** A square for each number, the first row at the top; the numbers are written in them when there is room. */
function drawHeatmap(ctx, { rows, columns, at: [left0, bottom0], values }, color, frame) {
  const rgb = [1, 3, 5].map((i) => parseInt(color.slice(i, i + 2), 16));
  const largest = Math.max(...values.filter(Number.isFinite).map(Math.abs), 0);
  const [width, height] = [frame.sx, frame.sy];
  const size = Math.min(width / 3.4, height / 2.2, 15);
  ctx.save();
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.font = `${size}px system-ui, sans-serif`;
  values.forEach((v, k) => {
    const [i, j] = [Math.floor(k / columns), k % columns];
    const [x0, x1] = [frame.px(left0 + j), frame.px(left0 + j + 1)];
    const [y0, y1] = [frame.py(bottom0 + rows - i), frame.py(bottom0 + rows - i - 1)];
    if (![x0, x1, y0, y1].every(Number.isFinite) || x1 < 0 || x0 > frame.width || y1 < 0 || y0 > frame.height) return;
    const shade = Number.isFinite(v) ? heatColor(v, largest, rgb) : [230, 230, 230];
    ctx.fillStyle = `rgb(${shade})`;
    ctx.fillRect(x0, y0, x1 - x0 + 0.5, y1 - y0 + 0.5);  // no gaps between them
    if (size < 8 || !Number.isFinite(v)) return;
    ctx.fillStyle = shade[0] * 0.3 + shade[1] * 0.59 + shade[2] * 0.11 < 140 ? "#fff" : "#333";
    ctx.fillText(Math.abs(v) >= 1000 ? v.toExponential(0) : String(Number(v.toPrecision(2))).replace("-", "−"), (x0 + x1) / 2, (y0 + y1) / 2);
  });
  ctx.strokeStyle = "#999";
  ctx.lineWidth = 1;
  const [left, top] = [frame.px(left0), frame.py(bottom0 + rows)];
  ctx.strokeRect(left, top, frame.px(left0 + columns) - left, frame.py(bottom0) - top);
  ctx.restore();
}

export function drawPlane(ctx, width, height, view, items, options = {}) {
  const frame = new Frame(view, width, height);
  ctx.fillStyle = "#fff";
  ctx.fillRect(0, 0, width, height);
  drawGrid(ctx, frame, options);
  for (const { color, plots } of items) {
    for (const plot of plots) if (plot.type === "heatmap") drawHeatmap(ctx, plot, color, frame);
    for (const plot of plots) if (plot.type === "region") shade(ctx, plot.test, color, frame);
  }
  ctx.lineJoin = "round";
  ctx.lineCap = "round";
  for (const { color, plots, ranges, selected } of items) {
    ctx.strokeStyle = color;
    ctx.lineWidth = selected ? LINE_WIDTH + 1 : LINE_WIDTH;
    for (const plot of plots) {
      if (plot.type === "y" || plot.type === "x") strokePieces(ctx, sampleFunction(plot.f, frame, plot.type === "x"));
      else if (plot.type === "curve") strokePieces(ctx, sampleCurve(plot.x, plot.y, ranges[plot.params[0]], frame));
      else if (plot.type === "path") {
        const places = plot.points.map(([x, y]) => [frame.px(x), frame.py(y)]).filter((p) => p.every((v) => Math.abs(v) < 1e6));
        ctx.lineWidth = LINE_WIDTH * 0.8;
        if (places.length > 1) strokePieces(ctx, [places]);
        ctx.lineWidth = selected ? LINE_WIDTH + 1 : LINE_WIDTH;
        const isCrowded = places.length > 400 * plot.every;
        places.forEach(([x, y], i) => {
          if (i === places.length - 1) dot(ctx, x, y, color, 5);  // where it ends
          else if (i % plot.every === 0 && !isCrowded) dot(ctx, x, y, color, 3);
        });
      }
      else if (plot.type === "segment") {
        const along = (axis) => (t) => plot.from[axis] + (plot.to[axis] - plot.from[axis]) * t;  // not straight on logarithmic axes
        strokePieces(ctx, sampleCurve(along(0), along(1), [0, 1], frame));
      }
      else if (plot.type === "arrow") {
        const end = [frame.px(plot.to[0]), frame.py(plot.to[1])];  // 0 is infinitely far away on a logarithmic axis
        const start = plot.from ? [frame.px(plot.from[0]), frame.py(plot.from[1])] : [frame.logX ? 0 : frame.px(0), frame.logY ? height : frame.py(0)];
        if ([...start, ...end].every(Number.isFinite)) arrow(ctx, start, end, color);
      }
      else if (plot.type === "implicit") strokeSegments(ctx, contour(plot.f, frame));
      else if (plot.type === "region") for (const { f, strict } of plot.borders) strokeSegments(ctx, contour(f, frame).filter((segment) => isBorder(plot.test, segment, frame)), strict);
    }
  }
  for (const { color, plots } of items) {
    for (const plot of plots) {
      if (plot.type !== "points") continue;
      const radius = plot.points.length > 100 ? 2.5 : 5;
      for (const [x, y] of plot.points) if (Number.isFinite(x + y)) dot(ctx, frame.px(x), frame.py(y), color, radius);
    }
  }
  return frame;
}

// ---- points worth knowing ------------------------------------------------------------------------------

/**
 * Where a curve y = f(x) meets the axes, turns, or meets the others, inside the frame: [{x, y}, ...].
 */
export function notablePoints(f, others, frame) {
  const found = [];
  const add = (x, y) => {
    if (!Number.isFinite(y) || y < frame.bottom || y > frame.top) return;
    if (found.some((p) => Math.abs(frame.px(p.x) - frame.px(x)) < 3 && Math.abs(frame.py(p.y) - frame.py(y)) < 3)) return;
    const snap = (v, pixel) => {  // 1 and not 0.9999999998
      const nice = Number(v.toPrecision(7));
      return Math.abs(nice - v) < pixel * 1e-4 ? nice : v;
    };
    const [pixelX, pixelY] = [frame.pixelX(x), frame.pixelY(y)];
    found.push({ x: snap(Math.abs(x) < 1e-9 * pixelX ? 0 : x, pixelX), y: snap(Math.abs(y) < 1e-9 * pixelY ? 0 : y, pixelY) });
  };
  const steps = Math.round(frame.width / 2);
  const xs = Array.from({ length: steps + 1 }, (_, i) => frame.x(frame.width * i / steps));
  const zeros = (g, accept) => {
    let a = g(xs[0]);
    for (let i = 1; i <= steps; i++) {
      const b = g(xs[i]);
      if (a === 0) accept(xs[i - 1]);
      else if (a * b < 0) {
        let [lo, hi] = [xs[i - 1], xs[i]];
        for (let n = 0; n < 60; n++) {
          const middle = (lo + hi) / 2;
          if (g(middle) > 0 === a > 0) lo = middle;
          else hi = middle;
        }
        if (Math.abs(g(lo)) <= Math.max(Math.abs(a), Math.abs(b)) * 0.5) accept((lo + hi) / 2);  // else it is a jump
      }
      a = b;
    }
  };
  zeros(f, (x) => add(x, 0));
  if (frame.left < 0 && frame.right > 0) add(0, f(0));
  for (const other of others) zeros((x) => f(x) - other(x), (x) => add(x, f(x)));
  for (const sign of [1, -1]) {
    const g = (x) => sign * f(x);
    for (let i = 1; i < steps; i++) {
      const [a, b, c] = [g(xs[i - 1]), g(xs[i]), g(xs[i + 1])];
      if (!(b > a && b >= c) || Math.abs(b - a) + Math.abs(b - c) < 1e-12 * Math.abs(b)) continue;
      let [lo, hi] = [xs[i - 1], xs[i + 1]];
      for (let n = 0; n < 80; n++) {
        const m1 = lo + (hi - lo) / 3;
        const m2 = hi - (hi - lo) / 3;
        if (g(m1) < g(m2)) lo = m1;
        else hi = m2;
      }
      const x = (lo + hi) / 2;
      // An extremum is known only to half of the digits: look for a round number next to it.
      const nice = Number(x.toFixed(6));
      const best = g(nice) >= g(x) - 1e-11 * Math.max(1, Math.abs(g(x))) ? nice : x;
      if (Math.abs(g(best) - b) < Math.abs(b - a) + Math.abs(b - c) + frame.pixelY(b)) add(best, f(best));
    }
  }
  return found.slice(0, 200);
}
