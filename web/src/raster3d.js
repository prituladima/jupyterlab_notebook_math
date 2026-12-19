// Copyright (c) 2026 Dmytro Prytula
// SPDX-License-Identifier: MIT

// Draws space with the processor: triangles, lines, balls and flat texts with a depth for every pixel. Works everywhere, and
// makes the pictures of cells. gpu3d.js does the same with the graphics card.
import { drawText } from "./plot3d.js";

export class Raster {
  constructor(width, height) {
    this.width = width;
    this.height = height;
    this.image = new ImageData(width, height);
    this.pixels = new Uint32Array(this.image.data.buffer).fill(0xFFFFFFFF);
    this.depth = new Float32Array(width * height);  // 1 / distance: the larger, the closer
  }

  /** Draws see-through surfaces over everything else: each item is a layer with what is the closest of it. */
  layers(items, camera) {
    const { pixels, depth } = this;
    const layers = items.map(({ meshes, opacity }) => {
      this.pixels = new Uint32Array(pixels.length);
      this.depth = new Float32Array(depth.length);
      for (const mesh of meshes) this.mesh(mesh, camera);
      return { pixels: this.pixels, depth: this.depth, opacity };
    });
    [this.pixels, this.depth] = [pixels, depth];
    const blend = (under, over, shift, opacity) => Math.round((under >> shift & 255) * (1 - opacity) + (over >> shift & 255) * opacity) << shift;
    for (let at = 0; at < pixels.length; at++) {
      let before = depth[at];
      for (;;) {  // from the back to the front
        let next = null;
        for (const layer of layers) if (layer.depth[at] > before && (!next || layer.depth[at] < next.depth[at])) next = layer;
        if (!next) break;
        before = next.depth[at];
        const [under, over] = [pixels[at], next.pixels[at]];
        pixels[at] = 0xFF000000 | blend(under, over, 16, next.opacity) | blend(under, over, 8, next.opacity) | blend(under, over, 0, next.opacity);
      }
    }
  }

  mesh({ position, normal, index, color, inside, anywhere = false }, camera) {
    const count = position.length / 3;
    const screen = new Float64Array(3 * count);
    const light = new Float64Array(count);
    for (let k = 0; k < count; k++) {
      const p = camera.project(position[3 * k], position[3 * k + 1], position[3 * k + 2]);
      screen.set(p, 3 * k);
      let [nx, ny, nz] = camera.rotate(normal[3 * k], normal[3 * k + 1], normal[3 * k + 2]);
      if (nz < 0) [nx, ny, nz] = [-nx, -ny, -nz];
      const l = Math.max(0, -0.35 * nx + 0.55 * ny + 0.76 * nz);
      light[k] = 0.62 + 0.45 * l;
    }
    for (let i = 0; i < index.length; i += 3) this.triangle(index[i], index[i + 1], index[i + 2], screen, position, light, color, inside, anywhere);
  }

  triangle(a, b, c, screen, position, light, color, inside, anywhere) {
    const [ax, ay, bx, by, cx, cy] = [screen[3 * a], screen[3 * a + 1], screen[3 * b], screen[3 * b + 1], screen[3 * c], screen[3 * c + 1]];
    const x0 = Math.max(0, Math.ceil(Math.min(ax, bx, cx) - 0.5));
    const x1 = Math.min(this.width - 1, Math.floor(Math.max(ax, bx, cx) + 0.5));
    const y0 = Math.max(0, Math.ceil(Math.min(ay, by, cy) - 0.5));
    const y1 = Math.min(this.height - 1, Math.floor(Math.max(ay, by, cy) + 0.5));
    if (x0 > x1 || y0 > y1) return;
    for (let axis = 0; axis < 3 && !anywhere; axis++) {  // all of it outside the box
      const [p, q, r] = [position[3 * a + axis], position[3 * b + axis], position[3 * c + axis]];
      if (p > 1 && q > 1 && r > 1 || p < -1 && q < -1 && r < -1) return;
    }
    if (inside && inside[a] < 0 && inside[b] < 0 && inside[c] < 0) return;
    const area = (bx - ax) * (cy - ay) - (cx - ax) * (by - ay);
    if (Math.abs(area) < 1e-9) return;
    const [wbx, wby] = [(cy - ay) / area, -(cx - ax) / area];  // how the weights of b and c change with x and y
    const [wcx, wcy] = [-(by - ay) / area, (bx - ax) / area];
    const [za, zb, zc] = [screen[3 * a + 2], screen[3 * b + 2], screen[3 * c + 2]];
    for (let y = y0; y <= y1; y++) {
      for (let x = x0; x <= x1; x++) {
        const wb = (x - ax) * wbx + (y - ay) * wby;
        const wc = (x - ax) * wcx + (y - ay) * wcy;
        const wa = 1 - wb - wc;
        if (wa < -1e-6 || wb < -1e-6 || wc < -1e-6) continue;
        const z = wa * za + wb * zb + wc * zc;
        const at = y * this.width + x;
        if (z <= this.depth[at]) continue;
        if (inside && wa * inside[a] + wb * inside[b] + wc * inside[c] < 0) continue;
        const px = wa * position[3 * a] + wb * position[3 * b] + wc * position[3 * c];
        const py = wa * position[3 * a + 1] + wb * position[3 * b + 1] + wc * position[3 * c + 1];
        const pz = wa * position[3 * a + 2] + wb * position[3 * b + 2] + wc * position[3 * c + 2];
        if (!anywhere && (px > 1.0002 || px < -1.0002 || py > 1.0002 || py < -1.0002 || pz > 1.0002 || pz < -1.0002)) continue;
        this.depth[at] = z;
        const brightness = wa * light[a] + wb * light[b] + wc * light[c];
        const channel = (v) => Math.min(255, v * brightness) | 0;
        this.pixels[at] = 0xFF000000 | channel(color[2]) << 16 | channel(color[1]) << 8 | channel(color[0]);
      }
    }
  }

  /** Mixes a colour into a pixel: coverage is the part of the pixel that the shape covers, for smooth edges. */
  blend(at, r, g, b, coverage) {
    const under = this.pixels[at];
    const mix = (from, to) => from + (to - from) * coverage + 0.5 | 0;
    this.pixels[at] = 0xFF000000 | mix(under >> 16 & 255, b) << 16 | mix(under >> 8 & 255, g) << 8 | mix(under & 255, r);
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
        const [r, g, b] = rgb.map((v) => Math.max(0, Math.min(255, v * shade)));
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
    const { width, height, coverage, front } = this;
    const touched = [];
    const visit = (i, j, ax, ay, az, dx, dy, dz, square) => {
      if (i < 0 || j < 0 || i >= width || j >= height) return;
      const t = square ? Math.max(0, Math.min(1, ((i - ax) * dx + (j - ay) * dy) / square)) : 0;
      const covered = Math.min(1, radius + 0.5 - Math.hypot(i - ax - t * dx, j - ay - t * dy));
      const at = j * width + i;
      if (covered <= coverage[at]) return;
      const z = (az + t * dz) * 1.004;
      if (z <= this.depth[at]) return;
      if (coverage[at] === 0) touched.push(at);
      coverage[at] = covered;
      front[at] = z;
    };
    for (let k = 1; k < points.length; k++) {
      const [ax, ay, az] = points[k - 1];
      const [dx, dy, dz] = [points[k][0] - ax, points[k][1] - ay, points[k][2] - az];
      if (!Number.isFinite(ax + ay + dx + dy)) continue;
      const square = dx * dx + dy * dy;
      const length = Math.sqrt(square);
      const steep = Math.abs(dy) > Math.abs(dx);
      const [a, along, b, across] = steep ? [ay, dy, ax, dx] : [ax, dx, ay, dy];
      const limit = steep ? height : width;
      const spread = length ? (radius + 1) * length / Math.abs(along) : radius + 1;
      const from = Math.max(0, Math.floor(Math.min(a, a + along) - radius - 1));
      const to = Math.min(limit - 1, Math.ceil(Math.max(a, a + along) + radius + 1));
      for (let m = from; m <= to; m++) {
        const center = b + across * (along ? Math.max(0, Math.min(1, (m - a) / along)) : 0);
        for (let n = Math.floor(center - spread); n <= Math.ceil(center + spread); n++) {
          if (steep) visit(n, m, ax, ay, az, dx, dy, dz, square);
          else visit(m, n, ax, ay, az, dx, dy, dz, square);
        }
      }
    }
    for (const at of touched) {
      this.blend(at, ...rgb, coverage[at]);
      if (coverage[at] > 0.5) this.depth[at] = front[at];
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
      for (let y = y0; y <= y1; y++) {
        for (let x = x0; x <= x1; x++) {
          let covered = 0;
          let z = 0;
          for (let s = 0; s < samples * samples; s++) {
            const px = x + (s % samples + 0.5) / samples - 0.5;
            const py = y + (Math.floor(s / samples) + 0.5) / samples - 0.5;
            const wb = ((px - ax) * (cy - ay) - (py - ay) * (cx - ax)) / area;
            const wc = ((py - ay) * (bx - ax) - (px - ax) * (by - ay)) / area;
            const wa = 1 - wb - wc;
            if (wa < 0 || wb < 0 || wc < 0) continue;
            z = wa * az + wb * bz + wc * cz;
            const [ta, tb, tc] = [wa * az / z, wb * bz / z, wc * cz / z];  // closer parts take more of the screen
            covered += mask.at(ta * pa[0] + tb * pb[0] + tc * pc[0], ta * pa[1] + tb * pb[1] + tc * pc[1]);
          }
          const coverage = covered / samples ** 2;
          const at = y * this.width + x;
          if (coverage < 0.01 || z * 1.003 <= this.depth[at]) continue;
          this.blend(at, r, g, b, coverage);
          if (coverage > 0.5) this.depth[at] = z * 1.003;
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
    const value = (x, y) => x < 0 || y < 0 || x >= width || y >= rows ? 0 : data[4 * (y * width + x) + 3] / 255;
    mask = {
      width, height: rows,
      at(u, v) {
        const [x, y] = [u * width - 0.5, v * rows - 0.5];
        const [i, j] = [Math.floor(x), Math.floor(y)];
        const [s, t] = [x - i, y - j];
        return (value(i, j) * (1 - s) + value(i + 1, j) * s) * (1 - t) + (value(i, j + 1) * (1 - s) + value(i + 1, j + 1) * s) * t;
      },
    };
    masks.set(key, mask);
  }
  return mask;
}
