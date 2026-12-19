// Copyright (c) 2026 Dmytro Prytula
// SPDX-License-Identifier: MIT

// The graph beside the formulas: redraws itself, and turns the mouse into views, dragged points and coordinates.
import { changeScale, isLog, label } from "./axes.js";
import { DEFAULT_VIEW as DEFAULT_PLANE, Frame, dot, drawPlane, notablePoints } from "./plot2d.js";
import { DEFAULT_VIEW as DEFAULT_SPACE, buildScene, drawSpace, isFor } from "./plot3d.js";
import { Gpu } from "./gpu3d.js";

const NEAR = 9;
const TURN_MS = 600;
const TOP = { turn: 0, tilt: Math.PI / 2 };

export class Graph {
  /**
   * @param onView   (view) the user has moved or zoomed the graph
   * @param onPoint  (item, plot, [x, y], drag) the user drags a point; returns false for points that cannot be moved
   * @param onSelect (row) the user pressed on a curve
   * @param onRest   () the mouse was released
   * @param useGpu   () whether 3D graphs are to be drawn by the graphics card
   */
  constructor(element, { onView, onPoint, onSelect, onRest, useGpu }) {
    this.element = element;
    this.useGpu = useGpu;
    Object.assign(this, { onView, onPoint, onSelect, onRest });
    this.canvas = element.appendChild(document.createElement("canvas"));
    this.overlay = element.appendChild(document.createElement("canvas"));
    this.items = [];
    this.notable = [];
    this.mark = null;
    /** Where a 3D graph is turning to, while it does. */
    this.heading = null;
    this.pending = 0;
    /** Pixels calculated for a pixel on the screen, per side, while a 3D graph moves. */
    this.quality = 1.5;
    this.resize = new ResizeObserver(() => this.draw());
    this.resize.observe(element);
    this.watchRatio();
    this.overlay.addEventListener("pointerdown", (event) => this.down(event));
    this.overlay.addEventListener("pointermove", (event) => this.move(event));
    this.overlay.addEventListener("pointerup", () => this.up());
    this.overlay.addEventListener("pointercancel", () => this.up());
    this.overlay.addEventListener("pointerleave", () => { if (!this.drag) this.setMark(null); });
    this.overlay.addEventListener("wheel", (event) => this.wheel(event), { passive: false });
    this.overlay.addEventListener("dblclick", (event) => { if (!this.is3d) this.zoom(0.5, event.offsetX, event.offsetY); });
  }

  /** Draws again when the window moves to a screen with other pixels, such as from a Retina screen to a monitor. */
  watchRatio() {
    this.ratio?.removeEventListener("change", this.ratioChanged);
    this.ratio = matchMedia(`(resolution: ${window.devicePixelRatio || 1}dppx)`);
    this.ratioChanged = () => {
      this.watchRatio();
      this.draw();
    };
    this.ratio.addEventListener("change", this.ratioChanged);
  }

  dispose() {
    this.resize.disconnect();
    this.ratio.removeEventListener("change", this.ratioChanged);
    this.dropGpu();
    cancelAnimationFrame(this.pending);
    this.stopTurning();
    clearTimeout(this.refine);
    clearTimeout(this.search);
  }

  show(scene, items) {
    this.scene = scene;
    this.is3d = scene.mode === "3d";
    this.view = this.is3d ? scene.view3 : scene.view;
    this.items = items;
    this.space = null;
    this.draw();
  }

  get width() { return this.element.clientWidth; }
  get height() { return this.element.clientHeight; }

  setView(view) {
    if (this.is3d && this.space && !isFor(this.space, view)) this.space = null;
    this.view = view;
    this.onView(view);
    this.draw();
  }

  /** Whether it is being moved: then everything that takes time has to wait. */
  get isMoving() { return !!this.drag || !!this.heading; }

  /** Whether a 3D graph is seen from the top, or is turning there. */
  get isFromTop() {
    return (this.heading ?? this.view).tilt > Math.PI / 2 - 1e-3;
  }

  /** Turns a 3D graph to the top, or back to the last position that was not the top: the view remembers it. */
  lookFromTop(fromTop) {
    if (fromTop === this.isFromTop) return;
    if (!fromTop) {
      this.turnTo(this.view.before ?? DEFAULT_SPACE);
      return;
    }
    const { turn, tilt } = this.heading ?? this.view;
    this.view = { ...this.view, before: { turn, tilt } };
    this.turnTo(TOP);
  }

  /** Without a jump, so that the eye can follow where things go. */
  turnTo({ turn, tilt }) {
    this.stopTurning();
    this.heading = { turn, tilt };
    const from = this.view;
    const way = ((turn - from.turn) % (2 * Math.PI) + 3 * Math.PI) % (2 * Math.PI) - Math.PI;  // the shorter one around
    const started = performance.now();
    const step = (now) => {
      const t = Math.min(1, Math.max(0, now - started) / TURN_MS);
      const s = t * t * t * (t * (6 * t - 15) + 10);  // starts and stops gently
      if (t === 1) this.heading = null;
      this.setView({ ...this.view, turn: t < 1 ? from.turn + way * s : turn, tilt: t < 1 ? from.tilt + (tilt - from.tilt) * s : tilt });
      if (t < 1) this.turning = requestAnimationFrame(step);
    };
    this.turning = requestAnimationFrame(step);
  }

  stopTurning() {
    cancelAnimationFrame(this.turning);
    this.heading = null;
  }

  home() {
    this.stopTurning();
    const { log = "", stepx, stepy, stepz } = this.view;
    this.setView({ ...(this.is3d ? DEFAULT_SPACE : DEFAULT_PLANE), stepx, stepy, stepz });
    for (const axis of log) this.setLog(axis, true, this.view[`step${axis}`]);
  }

  /** From where to where the axes reach, as places, see axes.js: {x: [min, max], ...}. */
  limits() {
    if (this.is3d) return { x: [...this.view.x], y: [...this.view.y], z: [...this.view.z] };
    const { placesX, placesY } = new Frame(this.view, this.width, this.height);
    return { x: [...placesX], y: [...placesY] };
  }

  /** The view that shows the limits, and has some other fields. */
  setLimits({ x, y, z }, more = {}) {
    if (this.is3d) return this.setView({ ...this.view, ...more, x, y, z });
    const w = x[1] - x[0];
    const ratio = this.height / (y[1] - y[0]) / (this.width / w);
    this.setView({ ...this.view, ...more, x: (x[0] + x[1]) / 2, y: (y[0] + y[1]) / 2, w, ratio });
  }

  /** Makes an axis logarithmic, or normal again. A step means something else then, so it goes. */
  setLog(axis, log, step) {
    if (isLog(this.view, axis) === log) return;
    const limits = this.limits();
    limits[axis] = changeScale(limits[axis], log);
    const names = ["x", "y", "z"].filter((name) => name === axis ? log : isLog(this.view, name)).join("");
    this.setLimits(limits, { log: names || undefined, [`step${axis}`]: step });
  }

  setStep(axis, step) {
    this.setView({ ...this.view, [`step${axis}`]: step });
  }

  /** The graphics card, if it is wanted and works; it has a canvas of its own. */
  gpu() {
    if (!this.is3d || !this.useGpu() || this.gpuFailed) {
      this.dropGpu();
      return null;
    }
    if (this.card) return this.card;
    const canvas = document.createElement("canvas");
    try {
      this.card = new Gpu(canvas, () => { if (this.card) this.gpuHasFailed(); });
      this.overlay.before(canvas);
    }
    catch (error) {
      this.gpuHasFailed(error);
    }
    return this.card ?? null;
  }

  gpuHasFailed(error) {
    console.error("Drawing with the processor, as the graphics card failed", error?.message ?? "");
    this.gpuFailed = true;
    this.dropGpu();
    this.draw();
  }

  dropGpu() {
    const { card } = this;
    this.card = null;
    card?.dispose();
    card?.canvas.remove();
  }

  draw() {
    if (this.pending) return;
    this.pending = requestAnimationFrame(() => {
      this.pending = 0;
      this.render(false);
    });
  }

  render(fine) {
    const { width, height } = this;
    if (!width || !height || !this.scene) return;
    const ratio = window.devicePixelRatio || 1;
    for (const canvas of [this.canvas, this.overlay]) {
      if (canvas.width === Math.round(width * ratio) && canvas.height === Math.round(height * ratio)) continue;
      canvas.width = Math.round(width * ratio);
      canvas.height = Math.round(height * ratio);
    }
    // Drawn by the processor: without a real graphics card, as in the IDE's browser, it has the smoother edges.
    const ctx = this.canvas.getContext("2d", { willReadFrequently: true });
    ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
    clearTimeout(this.refine);
    clearTimeout(this.search);
    const gpu = this.gpu();
    const options = { ...this.scene, isDark: document.body.classList.contains("dark") };
    if (gpu) {
      this.space ??= buildScene(this.items, this.view);
      try {
        gpu.draw(width, height, ratio, this.view, this.space, options);
      }
      catch (error) {
        return this.gpuHasFailed(error);
      }
      this.notable = [];
    }
    else if (this.is3d) {
      this.space ??= buildScene(this.items, this.view);
      ctx.fillStyle = "#fff";
      ctx.fillRect(0, 0, width, height);
      const started = performance.now();
      const quality = fine ? Math.max(3, 2 * ratio) : this.quality;
      drawSpace(ctx, width, height, this.view, this.space, options, quality, !fine);
      if (!fine) {  // while turning, as fine as this computer can do smoothly
        // A screen shows a frame every 16 ms, and the browser needs some of them too.
        this.time = 0.7 * (this.time ?? 8) + 0.3 * (performance.now() - started);
        if (this.time > 12 && quality > 1) [this.quality, this.time] = [quality > 1.5 ? 1.5 : 1, 8];
        else if (this.time < 4 && quality < 2) [this.quality, this.time] = [quality < 1.5 ? 1.5 : 2, 8];
      }
      // Not at once when the mouse only rests while it is pressed: a fine picture would delay the next movement.
      if (!fine) this.refine = setTimeout(() => this.render(true), this.drag ? 300 : 120);
      this.notable = [];
    }
    else {
      this.frame = drawPlane(ctx, width, height, this.view, this.items, this.scene);
      this.notable = [];
      this.search = setTimeout(() => this.findNotable(), 150);
    }
    this.drawOverlay();
  }

  // ---- points on curves --------------------------------------------------------------------------------

  /** Finds the zeros, extrema and intersections of the selected curve. */
  findNotable() {
    const selected = this.items.find((item) => item.selected);
    const plots = selected?.plots.filter((plot) => plot.type === "y") ?? [];
    if (plots.length === 0 || plots.length > 3) return;
    const all = this.items.flatMap((item) => item.plots).filter((plot) => plot.type === "y");
    this.notable = plots.flatMap((plot) => notablePoints(plot.f, all.filter((other) => other !== plot).slice(0, 8).map((other) => other.f), this.frame));
    this.drawOverlay();
  }

  drawOverlay() {
    const ratio = window.devicePixelRatio || 1;
    const ctx = this.overlay.getContext("2d");
    ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
    ctx.clearRect(0, 0, this.width, this.height);
    if (this.is3d) return;
    for (const p of this.notable) {
      dot(ctx, this.frame.px(p.x), this.frame.py(p.y), "#fff", 4.5);
      dot(ctx, this.frame.px(p.x), this.frame.py(p.y), "#9a9aa2", 3.5);
    }
    if (!this.mark) return;
    const { x, y, color } = this.mark;
    const [px, py] = [this.frame.px(x), this.frame.py(y)];
    dot(ctx, px, py, color, 5.5);
    const text = `(${label(x, 0.05 * this.frame.pixelX(x))}, ${label(y, 0.05 * this.frame.pixelY(y))})`;
    ctx.font = "13px system-ui, sans-serif";
    const textWidth = ctx.measureText(text).width;
    const left = Math.max(4, Math.min(this.width - textWidth - 16, px + 10));
    const top = py > 40 ? py - 34 : py + 12;
    ctx.fillStyle = "rgba(255, 255, 255, 0.94)";
    ctx.strokeStyle = "#c8c8ce";
    ctx.beginPath();
    ctx.roundRect(left, top, textWidth + 12, 23, 5);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = "#1b1b1f";
    ctx.textAlign = "left";
    ctx.textBaseline = "middle";
    ctx.fillText(text, left + 6, top + 12);
  }

  setMark(mark) {
    if (!mark && !this.mark) return;
    this.mark = mark;
    this.drawOverlay();
  }

  notableAt(px, py) {
    return this.notable.find((p) => Math.hypot(this.frame.px(p.x) - px, this.frame.py(p.y) - py) < NEAR);
  }

  pointAt(px, py) {
    for (const item of [...this.items].reverse()) {
      for (const plot of item.plots) {
        if (plot.type !== "points") continue;
        const point = plot.points.find(([x, y]) => Math.hypot(this.frame.px(x) - px, this.frame.py(y) - py) < NEAR + 2);
        if (point) return { item, plot, point };
      }
    }
    return null;
  }

  curveAt(px, py) {
    let best = null;
    for (const item of this.items) {
      for (const plot of item.plots) {
        if (plot.type !== "y") continue;
        for (let dx = -NEAR; dx <= NEAR; dx++) {  // also finds steep curves
          const distance = Math.hypot(dx, this.frame.py(plot.f(this.frame.x(px + dx))) - py) - (item.selected ? 2 : 0);
          if (distance < NEAR && (!best || distance < best.distance)) best = { item, plot, distance };
        }
      }
    }
    return best;
  }

  trace({ item, plot }, px) {
    const x = this.frame.x(px);
    const y = plot.f(x);
    this.setMark(Number.isFinite(y) ? { x, y, color: item.color } : null);
  }

  // ---- mouse -------------------------------------------------------------------------------------------

  down(event) {
    if (event.button !== 0) return;
    this.overlay.setPointerCapture(event.pointerId);
    const [x, y] = [event.offsetX, event.offsetY];
    this.stopTurning();
    this.drag = { x, y, view: this.view };
    if (this.is3d || !this.frame) return;
    const point = this.pointAt(x, y);
    if (point && this.onPoint(point.item, point.plot, null) !== false) {
      this.drag.point = point;
      this.setMark({ x: point.point[0], y: point.point[1], color: point.item.color });
      return;
    }
    if (this.notableAt(x, y)) return;
    const curve = this.curveAt(x, y);
    if (!curve) return;
    this.drag.curve = curve;
    this.onSelect(curve.item.row);
    this.trace(curve, x);
  }

  move(event) {
    const [x, y] = [event.offsetX, event.offsetY];
    const drag = this.drag;
    if (!drag) {
      if (this.is3d || !this.frame) return;
      const point = this.pointAt(x, y)?.point ?? null;
      const notable = this.notableAt(x, y);
      this.overlay.style.cursor = point || notable || this.curveAt(x, y) ? "pointer" : "";
      if (point) this.setMark({ x: point[0], y: point[1], color: "#55555c" });
      else this.setMark(notable ? { ...notable, color: "#55555c" } : null);
      return;
    }
    if (this.is3d) {
      const tilt = Math.max(-Math.PI / 2, Math.min(Math.PI / 2, drag.view.tilt + (y - drag.y) * 0.008));
      this.setView({ ...this.view, turn: drag.view.turn + (x - drag.x) * 0.008, tilt });
    }
    else if (drag.point) {
      const [toX, toY] = [this.frame.x(x), this.frame.y(y)];
      const place = [roundTo(toX, this.frame.pixelX(toX)), roundTo(toY, this.frame.pixelY(toY))];
      const moved = this.onPoint(drag.point.item, drag.point.plot, place, drag);
      if (moved) this.setMark({ x: moved[0], y: moved[1], color: drag.point.item.color });
    }
    else if (drag.curve) this.trace(drag.curve, x);
    else {
      const frame = new Frame(drag.view, this.width, this.height);
      this.setView({ ...drag.view, x: drag.view.x - (x - drag.x) / frame.sx, y: drag.view.y + (y - drag.y) / frame.sy });
    }
  }

  up() {
    if (this.drag?.curve) this.setMark(null);
    this.drag = null;
    this.onRest();
  }

  wheel(event) {
    event.preventDefault();
    const delta = event.deltaMode === 1 ? event.deltaY * 33 : event.deltaY;
    const turned = Math.max(-120, Math.min(120, delta));
    if (this.is3d && (event.ctrlKey || event.metaKey)) {  // the box itself, with the same numbers on it
      this.setView({ ...this.view, scale: Math.max(0.3, Math.min(5, (this.view.scale ?? 1) * Math.exp(-turned * 0.0008))) });
    }
    else this.zoom(Math.exp(turned * 0.0022), event.offsetX, event.offsetY);
  }

  /** Shows factor times as much, keeping what is at (px, py) in its place. */
  zoom(factor, px = this.width / 2, py = this.height / 2) {
    if (this.is3d) {
      const ranges = ["x", "y", "z"].map((axis) => {
        const [min, max] = this.view[axis];
        const [middle, half] = [(min + max) / 2, (max - min) / 2 * factor];
        return [axis, half > 1e-6 && half < (isLog(this.view, axis) ? 50 : 1e9) ? [middle - half, middle + half] : [min, max]];
      });
      this.setView({ ...this.view, ...Object.fromEntries(ranges) });
      return;
    }
    const w = this.view.w * factor;
    if (w < 1e-9 || w > 1e15) return;
    if (factor > 1 && Object.entries(this.limits()).some(([axis, [min, max]]) => isLog(this.view, axis) && max - min > 100)) return;
    const { sx, sy } = new Frame(this.view, this.width, this.height);
    const [x, y] = [this.view.x + (px - this.width / 2) / sx, this.view.y + (this.height / 2 - py) / sy];
    this.setView({ ...this.view, w, x: x + (this.view.x - x) * factor, y: y + (this.view.y - y) * factor });
  }
}

/** v with no more digits than can be told apart on the screen. */
export function roundTo(v, pixel) {
  const digits = Math.max(0, Math.min(15, -Math.floor(Math.log10(pixel))));
  return Number(v.toFixed(digits));
}
