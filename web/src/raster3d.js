// Copyright (c) 2026 Dmytro Prytula
// SPDX-License-Identifier: MIT

// Draws space with the processor: triangles, lines, balls and flat texts with a depth for every pixel. Works everywhere, and
// makes the pictures of cells. gpu3d.js does the same with the graphics card.
import { colorInDark, hasColor, turnedAround } from "./dark.js";
import { CAMERA, drawText } from "./plot3d.js";

/** Brightness is from 0.6 to 1.1; a colour is calculated once for each of so many steps. */
const SHADES = 1024;
const DARKEST = 0.6;
const SHADE_STEP = SHADES / 0.5;
const shades = new Map();

/**
 * How bright a surface is that gets so much of the light, from 0 to 1: mat, so that its colour stays the same everywhere,
 * with a small soft gleam where the light meets it straight. The same as in gpu3d.js.
 */
export const brightness = (light) => 0.62 + 0.36 * light + 0.07 * light ** 24;

/** A colour in all its shades, as pixels. */
function shadesOf(rgb, isDark) {
  const key = `${rgb} ${isDark}`;
  let table = shades.get(key);
  if (!table) {
    if (shades.size > 100) shades.clear();
    table = Uint32Array.from({ length: SHADES + 1 }, (_, i) => {
      const shaded = (isDark ? colorInDark(rgb) : rgb).map((v) => Math.min(255, v * (DARKEST + (i + 0.5) / SHADE_STEP)));
      const [r, g, b] = isDark ? turnedAround(shaded) : shaded;
      return (0xFF000000 | b << 16 | g << 8 | r) >>> 0;
    });
    shades.set(key, table);
  }
  return table;
}

const prepared = new WeakMap();

/**
 * What does not depend on the view: whole has the triangles that are drawn as they are, and cut those that the sides of
 * the box or a condition go through, three numbers each. The others are never seen.
 */
function prepare(mesh) {
  let result = prepared.get(mesh);
  if (result) return result;
  const { position, index, inside, anywhere } = mesh;
  const whole = [];
  const cut = [];
  for (let i = 0; i < index.length; i += 3) {
    const [a, b, c] = [index[i], index[i + 1], index[i + 2]];
    let isCut = false;
    let isOut = false;
    for (let axis = 0; axis < 3 && !anywhere; axis++) {
      const [p, q, r] = [position[3 * a + axis], position[3 * b + axis], position[3 * c + axis]];
      if (p > 1 && q > 1 && r > 1 || p < -1 && q < -1 && r < -1) isOut = true;
      if (Math.max(p, q, r) > 1.0002 || Math.min(p, q, r) < -1.0002) isCut = true;
    }
    if (inside) {
      if (inside[a] < 0 && inside[b] < 0 && inside[c] < 0) isOut = true;
      if (!(inside[a] >= 0 && inside[b] >= 0 && inside[c] >= 0)) isCut = true;
    }
    if (!isOut) (isCut ? cut : whole).push(a, b, c);
  }
  const count = position.length / 3;
  result = {
    position: Float64Array.from(position), normal: Float64Array.from(mesh.normal), whole: Uint32Array.from(whole), cut: Uint32Array.from(cut),
    screen: new Float64Array(3 * count), light: new Float64Array(count),
  };
  prepared.set(mesh, result);
  return result;
}

const EDGE = 1e-6;

/** The pixels and depths of see-through items, kept from one picture to the next: making large arrays takes long. */
const spare = [];

export class Raster {
  constructor(width, height) {
    this.width = width;
    this.height = height;
    this.image = new ImageData(width, height);
    this.pixels = new Uint32Array(this.image.data.buffer).fill(0xFFFFFFFF);
    this.depth = new Float32Array(width * height);  // 1 / distance: the larger, the closer
    /** Whether it is for a dark theme, see dark.js. */
    this.isDark = false;
    /** The part that meshes were drawn to. */
    this.bounds = { top: height, bottom: -1, left: width, right: -1 };
  }

  /** Makes it empty, to be used again. */
  clear() {
    this.pixels.fill(0xFFFFFFFF);
    this.depth.fill(0);
  }

  /** Draws see-through surfaces over everything else: each item is a layer with what is the closest of it. */
  layers(items, camera) {
    const { pixels, depth, width } = this;
    const { bounds } = this;
    this.bounds = { top: this.height, bottom: -1, left: width, right: -1 };
    const layers = items.map(({ meshes, opacity }, i) => {
      if (spare[i]?.depth.length !== depth.length) spare[i] = { pixels: new Uint32Array(pixels.length), depth: new Float32Array(depth.length) };
      else spare[i].depth.fill(0);
      [this.pixels, this.depth] = [spare[i].pixels, spare[i].depth];
      for (const mesh of meshes) this.mesh(mesh, camera);
      return { ...spare[i], over: Math.round(opacity * 256) };
    });
    spare.length = items.length;
    const { top, bottom, left, right } = this.bounds;
    [this.pixels, this.depth, this.bounds] = [pixels, depth, bounds];
    const count = layers.length;
    const depths = layers.map((layer) => layer.depth);
    const colors = layers.map((layer) => layer.pixels);
    const overs = layers.map((layer) => layer.over);
    const mix = (at, color, over) => {
      const under = pixels[at];
      // Red and blue at once, then green: each has room for 8 more bits above it.
      const redBlue = ((under & 0xFF00FF) * (256 - over) + (color & 0xFF00FF) * over) / 256 & 0xFF00FF;
      const green = ((under & 0xFF00) * (256 - over) + (color & 0xFF00) * over) / 256 & 0xFF00;
      pixels[at] = 0xFF000000 | redBlue | green;
    };
    if (count <= 2) {  // nearly always: a surface, and the plane of x and y
      const [depthA, depthB = depthA] = depths;
      const [colorA, colorB] = colors;
      const [overA, overB] = overs;
      for (let y = top; y <= bottom; y++) {
        for (let at = y * width + left, end = y * width + right; at <= end; at++) {
          const behind = depth[at], a = depthA[at], b = depthB[at];
          if (a <= behind && b <= behind) continue;
          if (count === 1) mix(at, colorA[at], overA);
          else if (a < b) {
            if (a > behind) mix(at, colorA[at], overA);
            mix(at, colorB[at], overB);
          }
          else {
            if (b > behind && b < a) mix(at, colorB[at], overB);
            mix(at, colorA[at], overA);
          }
        }
      }
      return;
    }
    for (let y = top; y <= bottom; y++) for (let at = y * width + left, end = y * width + right; at <= end; at++) {
      let before = depth[at];
      for (;;) {  // from the back to the front
        let next = -1;
        let nearest = Infinity;
        for (let k = 0; k < count; k++) {
          const d = depths[k][at];
          if (d > before && d < nearest) {
            nearest = d;
            next = k;
          }
        }
        if (next < 0) break;
        before = nearest;
        mix(at, colors[next][at], overs[next]);
      }
    }
  }

  mesh(mesh, camera) {
    const { position, normal, whole, cut, screen, light } = prepare(mesh);
    const { sinTurn, cosTurn, sinTilt, cosTilt, centerX, centerY, zoom } = camera;
    for (let k = 0, i = 0; k < light.length; k++, i += 3) {  // as Camera.project and rotate do it
      const [x, y, z] = [position[i], position[i + 1], position[i + 2]];
      const away = x * sinTurn + y * cosTurn;
      const closeness = 1 / (CAMERA - z * sinTilt + away * cosTilt);
      screen[i] = centerX + (x * cosTurn - y * sinTurn) * closeness * zoom;
      screen[i + 1] = centerY - (z * cosTilt + away * sinTilt) * closeness * zoom;
      screen[i + 2] = closeness;
      const [nx, ny, nz] = [normal[i], normal[i + 1], normal[i + 2]];
      const nAway = nx * sinTurn + ny * cosTurn;
      const near = nz * sinTilt - nAway * cosTilt;
      const l = -0.35 * (nx * cosTurn - ny * sinTurn) + 0.55 * (nz * cosTilt + nAway * sinTilt) + 0.76 * near;
      light[k] = brightness(Math.min(1, Math.max(0, near < 0 ? -l : l)));
    }
    const table = shadesOf(mesh.color, this.isDark);
    this.triangles(whole, screen, light, table, null, null, false);
    this.triangles(cut, screen, light, table, position, mesh.inside, !mesh.anywhere);
  }

  /** position is null for triangles that are not cut off. Everything is linear along a row of pixels. */
  triangles(index, screen, light, table, position, inside, isBoxed) {
    const { width, height, depth, pixels, bounds } = this;
    let { top, bottom, left, right } = bounds;
    for (let i = 0; i < index.length; i += 3) {
      const [a, b, c] = [index[i], index[i + 1], index[i + 2]];
      const ax = screen[3 * a], ay = screen[3 * a + 1], bx = screen[3 * b], by = screen[3 * b + 1], cx = screen[3 * c], cy = screen[3 * c + 1];
      const y0 = Math.max(0, Math.ceil(Math.min(ay, by, cy) - EDGE));
      const y1 = Math.min(height - 1, Math.floor(Math.max(ay, by, cy) + EDGE));
      if (!(y0 <= y1)) continue;
      const x0 = Math.max(0, Math.ceil(Math.min(ax, bx, cx) - EDGE));
      const x1 = Math.min(width - 1, Math.floor(Math.max(ax, bx, cx) + EDGE));
      if (!(x0 <= x1)) continue;
      const area = (bx - ax) * (cy - ay) - (cx - ax) * (by - ay);
      if (Math.abs(area) < 1e-9) continue;
      if (y0 < top) top = y0;
      if (y1 > bottom) bottom = y1;
      if (x0 < left) left = x0;
      if (x1 > right) right = x1;
      const wbx = (cy - ay) / area, wby = -(cx - ax) / area;  // how the weights of b and c change with x and y
      const wcx = -(by - ay) / area, wcy = (bx - ax) / area;
      const wax = -wbx - wcx;
      const za = screen[3 * a + 2], zab = screen[3 * b + 2] - za, zac = screen[3 * c + 2] - za;
      const la = light[a], lab = light[b] - la, lac = light[c] - la;
      const zx = wbx * zab + wcx * zac;
      const lx = (wbx * lab + wcx * lac) * SHADE_STEP;
      for (let y = y0; y <= y1; y++) {
        const wb = -ax * wbx + (y - ay) * wby;  // at x = 0
        const wc = -ax * wcx + (y - ay) * wcy;
        const wa = 1 - wb - wc;
        let from = x0;
        let to = x1;
        // Where each of the weights is not negative.
        if (wax > 1e-12) from = Math.max(from, Math.ceil((-EDGE - wa) / wax));
        else if (wax < -1e-12) to = Math.min(to, Math.floor((-EDGE - wa) / wax));
        else if (wa < -EDGE) continue;
        if (wbx > 1e-12) from = Math.max(from, Math.ceil((-EDGE - wb) / wbx));
        else if (wbx < -1e-12) to = Math.min(to, Math.floor((-EDGE - wb) / wbx));
        else if (wb < -EDGE) continue;
        if (wcx > 1e-12) from = Math.max(from, Math.ceil((-EDGE - wc) / wcx));
        else if (wcx < -1e-12) to = Math.min(to, Math.floor((-EDGE - wc) / wcx));
        else if (wc < -EDGE) continue;
        let z = za + wb * zab + wc * zac + from * zx;
        let l = (la + wb * lab + wc * lac - DARKEST) * SHADE_STEP + from * lx;
        const row = y * width;
        if (position === null) {
          for (let at = row + from, end = row + to; at <= end; at++, z += zx, l += lx) {
            if (z <= depth[at]) continue;
            depth[at] = z;
            pixels[at] = table[l | 0];
          }
          continue;
        }
        for (let x = from; x <= to; x++, z += zx, l += lx) {
          const at = row + x;
          if (z <= depth[at]) continue;
          const [vb, vc] = [wb + x * wbx, wc + x * wcx];
          const va = 1 - vb - vc;
          if (inside && !(va * inside[a] + vb * inside[b] + vc * inside[c] >= 0)) continue;
          if (isBoxed) {
            const px = va * position[3 * a] + vb * position[3 * b] + vc * position[3 * c];
            const py = va * position[3 * a + 1] + vb * position[3 * b + 1] + vc * position[3 * c + 1];
            const pz = va * position[3 * a + 2] + vb * position[3 * b + 2] + vc * position[3 * c + 2];
            if (px > 1.0002 || px < -1.0002 || py > 1.0002 || py < -1.0002 || pz > 1.0002 || pz < -1.0002) continue;
          }
          depth[at] = z;
          pixels[at] = table[l | 0];
        }
      }
    }
    this.bounds = { top, bottom, left, right };
  }

  /** Mixes a colour into a pixel: coverage is the part of the pixel that the shape covers, for smooth edges. */
  blend(at, r, g, b, coverage) {
    const under = this.pixels[at];
    const [ur, ug, ub] = [under & 255, under >> 8 & 255, under >> 16 & 255];
    this.pixels[at] = 0xFF000000 | (ub + (b - ub) * coverage + 0.5 | 0) << 16 | (ug + (g - ug) * coverage + 0.5 | 0) << 8 | (ur + (r - ur) * coverage + 0.5 | 0);
  }

  /** A ball, drawn slightly in front of a surface that it lies on. */
  ball([x, y, z], radius, rgb) {
    const front = z * 1.015;
    for (let j = Math.max(0, Math.floor(y - radius - 1)); j <= Math.min(this.height - 1, Math.ceil(y + radius + 1)); j++) {
      for (let i = Math.max(0, Math.floor(x - radius - 1)); i <= Math.min(this.width - 1, Math.ceil(x + radius + 1)); i++) {
        const coverage = Math.min(1, radius + 0.5 - Math.hypot(i - x, j - y));
        const at = j * this.width + i;
        if (coverage <= 0 || front <= this.depth[at]) continue;
        const shade = 1.1 - 0.45 * ((i - x + 0.4 * radius) ** 2 + (j - y + 0.4 * radius) ** 2) / radius ** 2;
        const shaded = (this.isDark ? colorInDark(rgb) : rgb).map((v) => Math.max(0, Math.min(255, v * shade)));
        const [r, g, b] = this.isDark ? turnedAround(shaded) : shaded;
        this.blend(at, r, g, b, coverage);
        if (coverage > 0.5) this.depth[at] = front;
      }
    }
  }

  /**
   * A line through projected points. Where its pieces meet, a pixel takes the largest coverage of them and not the sum, so
   * that a curve made of many pieces looks like a single stroke. Drawn slightly in front of a surface that it lies on.
   */
  line(points, radius, rgb) {
    this.coverage ??= new Float32Array(this.depth.length);
    this.front ??= new Float32Array(this.depth.length);
    this.touched ??= new Uint32Array(this.depth.length);
    const { width, height, coverage, front, touched, depth } = this;
    let count = 0;
    for (let k = 1; k < points.length; k++) {
      const [ax, ay, az] = points[k - 1];
      const dx = points[k][0] - ax, dy = points[k][1] - ay, dz = points[k][2] - az;
      if (!Number.isFinite(ax + ay + dx + dy)) continue;
      const square = dx * dx + dy * dy;
      const length = Math.sqrt(square);
      const steep = Math.abs(dy) > Math.abs(dx);
      const a = steep ? ay : ax, along = steep ? dy : dx, b = steep ? ax : ay, across = steep ? dx : dy;
      const limit = steep ? height : width;
      const side = steep ? width : height;
      const spread = length ? (radius + 1) * length / Math.abs(along) : radius + 1;
      const from = Math.max(0, Math.floor(Math.min(a, a + along) - radius - 1));
      const to = Math.min(limit - 1, Math.ceil(Math.max(a, a + along) + radius + 1));
      for (let m = from; m <= to; m++) {
        const center = b + across * (along ? Math.max(0, Math.min(1, (m - a) / along)) : 0);
        const end = Math.min(side - 1, Math.ceil(center + spread));
        for (let n = Math.max(0, Math.floor(center - spread)); n <= end; n++) {
          const x = (steep ? n : m) - ax;
          const y = (steep ? m : n) - ay;
          const t = square ? Math.max(0, Math.min(1, (x * dx + y * dy) / square)) : 0;
          const ox = x - t * dx, oy = y - t * dy;
          const covered = Math.min(1, radius + 0.5 - Math.sqrt(ox * ox + oy * oy));
          if (covered <= 0) continue;
          const at = steep ? m * width + n : n * width + m;
          if (covered <= coverage[at]) continue;
          const z = (az + t * dz) * 1.004;
          if (z <= depth[at]) continue;
          if (coverage[at] === 0) touched[count++] = at;
          coverage[at] = covered;
          front[at] = z;
        }
      }
    }
    const [r, g, b] = this.isDark && hasColor(rgb) ? turnedAround(rgb) : rgb;
    for (let i = 0; i < count; i++) {
      const at = touched[i];
      this.blend(at, r, g, b, coverage[at]);
      if (coverage[at] > 0.5) depth[at] = front[at];
      coverage[at] = 0;
    }
  }

  /**
   * Text on a flat piece of paper: corners are its projected corners, clockwise from the top left, mask what is written on
   * it, see textMask. Drawn slightly in front of a surface that it lies on.
   */
  text(corners, mask, [r, g, b]) {
    const places = [[0, 0], [1, 0], [1, 1], [0, 1]];
    for (const triangle of [[0, 1, 2], [0, 2, 3]]) {
      const [[ax, ay, az], [bx, by, bz], [cx, cy, cz]] = triangle.map((k) => corners[k]);
      const [pa, pb, pc] = triangle.map((k) => places[k]);
      const area = (bx - ax) * (cy - ay) - (cx - ax) * (by - ay);
      if (!(Math.abs(area) > 1e-3)) continue;
      const x0 = Math.max(0, Math.floor(Math.min(ax, bx, cx)));
      const x1 = Math.min(this.width - 1, Math.ceil(Math.max(ax, bx, cx)));
      const y0 = Math.max(0, Math.floor(Math.min(ay, by, cy)));
      const y1 = Math.min(this.height - 1, Math.ceil(Math.max(ay, by, cy)));
      // When seen at a low angle many points of the text fall on a pixel: it takes the mean of some of them.
      const texels = Math.sqrt(mask.width * mask.height / Math.abs(area));
      const samples = Math.max(2, Math.min(4, Math.ceil(texels * 1.5)));
      const { values, stride } = mask;
      const all = samples * samples;
      const wbx = (cy - ay) / area, wby = -(cx - ax) / area, wcx = -(by - ay) / area, wcy = (bx - ax) / area;
      // Places in the mask times closeness: these, and the closeness, change evenly on the screen.
      const [ua, ub, uc] = [pa, pb, pc].map((p, k) => p[0] * mask.width * [az, bz, cz][k]);
      const [va, vb, vc] = [pa, pb, pc].map((p, k) => p[1] * mask.height * [az, bz, cz][k]);
      const { width, depth } = this;
      for (let y = y0; y <= y1; y++) {
        for (let x = x0; x <= x1; x++) {
          const at = y * width + x;
          let covered = 0;
          let z = 0;
          for (let s = 0; s < all; s++) {
            const px = x + (s % samples + 0.5) / samples - 0.5 - ax;
            const py = y + ((s / samples | 0) + 0.5) / samples - 0.5 - ay;
            const wb = px * wbx + py * wby;
            const wc = px * wcx + py * wcy;
            const wa = 1 - wb - wc;
            if (wa < 0 || wb < 0 || wc < 0) continue;
            z = wa * az + wb * bz + wc * cz;
            // The mask has an empty edge of one pixel.
            const u = (wa * ua + wb * ub + wc * uc) / z + 0.5;
            const v = (wa * va + wb * vb + wc * vc) / z + 0.5;
            const i = u | 0, j = v | 0;
            const right = u - i, down = v - j;
            const k = j * stride + i;
            covered += (values[k] * (1 - right) + values[k + 1] * right) * (1 - down) + (values[k + stride] * (1 - right) + values[k + stride + 1] * right) * down;
          }
          const coverage = covered / all;
          if (coverage < 0.01 || z * 1.003 <= depth[at]) continue;
          this.blend(at, r, g, b, coverage);
          if (coverage > 0.5) depth[at] = z * 1.003;
        }
      }
    }
  }
}

const masks = new Map();

/** The picture of a text that is about so many pixels high. */
export function textMask(text, font, height) {
  const size = [10, 14, 20, 28, 40, 56, 80].find((s) => s >= height) ?? 80;
  const key = `${size} ${font} ${text}`;
  let mask = masks.get(key);
  if (!mask) {
    if (masks.size > 1000) masks.clear();
    const canvas = drawText(text, font, size);
    const { data, width, height: rows } = canvas.getContext("2d").getImageData(0, 0, canvas.width, canvas.height);
    const stride = width + 2;
    const values = new Float32Array(stride * (rows + 2));  // with an empty edge of one pixel
    for (let y = 0; y < rows; y++) for (let x = 0; x < width; x++) values[(y + 1) * stride + x + 1] = data[4 * (y * width + x) + 3] / 255;
    mask = { width, height: rows, values, stride };
    masks.set(key, mask);
  }
  return mask;
}
