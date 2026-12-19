// Copyright (c) 2026 Dmytro Prytula
// SPDX-License-Identifier: MIT

// Writes GIF files. All pictures of one have the same size and the same 255 colours; of each picture only what has changed
// since the one before is stored. Colours are numbers as in the data of a canvas: 0xAABBGGRR.

const COLORS = 255;
/** The number that means "as before". */
const SAME = 255;
/**
 * A part of the file that other programs pass over: the same colours for dark themes, as in png.js. Picture.java reads it
 * too. A name has 11 letters.
 */
const DARK_NAME = "MATHDARK1.0";

const red = (c) => c & 0xFF;
const green = (c) => c >> 8 & 0xFF;
const blue = (c) => c >> 16 & 0xFF;
/** Colours that differ only in the last 3 bits of red, green and blue are one while the palette is chosen. */
const cellOf = (c) => (c & 0xF8) << 7 | (c >> 8 & 0xF8) << 2 | c >> 19 & 0x1F;

/** The colours of some pictures as at most 255: boxes of similar colours are cut in two until there are enough. */
export function choosePalette(pictures) {
  const count = new Float64Array(0x8000);
  const sums = [0, 1, 2].map(() => new Float64Array(0x8000));
  for (const pixels of pictures) {
    for (const c of pixels) {
      const cell = cellOf(c);
      count[cell]++;
      sums[0][cell] += red(c);
      sums[1][cell] += green(c);
      sums[2][cell] += blue(c);
    }
  }
  const cells = [];
  // Large areas of one colour must not take all the others' places: the weight grows slower than the area.
  for (let i = 0; i < count.length; i++) if (count[i]) cells.push({ rgb: sums.map((sum) => sum[i] / count[i]), weight: Math.sqrt(count[i]), count: count[i] });
  const boxOf = (list) => {
    const weight = list.reduce((sum, cell) => sum + cell.weight, 0);
    const spread = [0, 1, 2].map((k) => {
      const mean = list.reduce((sum, cell) => sum + cell.rgb[k] * cell.weight, 0) / weight;
      return list.reduce((sum, cell) => sum + (cell.rgb[k] - mean) ** 2 * cell.weight, 0);
    });
    const axis = spread.indexOf(Math.max(...spread));
    return { list, weight, axis, error: list.length > 1 ? spread[axis] : 0 };
  };
  const boxes = [boxOf(cells)];
  while (boxes.length < COLORS) {
    const worst = boxes.reduce((best, box, i) => box.error > boxes[best].error ? i : best, 0);
    const { list, axis, error, weight } = boxes[worst];
    if (!(error > 0)) break;
    list.sort((a, b) => a.rgb[axis] - b.rgb[axis]);
    let at = 0;
    for (let half = 0; at < list.length - 1 && half < weight / 2; at++) half += list[at].weight;
    at = Math.max(1, at);
    boxes.splice(worst, 1, boxOf(list.slice(0, at)), boxOf(list.slice(at)));
  }
  const palette = boxes.map(({ list }) => {
    const total = list.reduce((sum, cell) => sum + cell.count, 0);
    return [0, 1, 2].map((k) => Math.round(list.reduce((sum, cell) => sum + cell.rgb[k] * cell.count, 0) / total));
  });
  const distance = ([r, g, b]) => 765 - r - g - b;
  const lightest = palette.reduce((best, rgb, i) => distance(rgb) < distance(palette[best]) ? i : best, 0);
  if (distance(palette[lightest]) < 24) palette[lightest] = [255, 255, 255];  // the background has to be white
  return palette;
}

/** Turns a picture into numbers of colours in the palette. */
export function paletteMapper(palette) {
  const known = new Map();
  const nearest = (c) => {
    let best = 0, least = Infinity;
    for (let i = 0; i < palette.length; i++) {
      const [r, g, b] = palette[i];
      const d = 2 * (r - red(c)) ** 2 + 4 * (g - green(c)) ** 2 + (b - blue(c)) ** 2;
      if (d < least) [best, least] = [i, d];
    }
    return best;
  };
  return (pixels) => {
    const result = new Uint8Array(pixels.length);
    let last = -1, index = 0;
    for (let i = 0; i < pixels.length; i++) {
      const c = pixels[i];
      if (c !== last) {
        last = c;
        index = known.get(c);
        if (index === undefined) known.set(c, index = nearest(c));
      }
      result[i] = index;
    }
    return result;
  };
}

/** The palette for dark themes: what the colours of the light pictures (as numbers) are on average in the dark ones. */
export function darkPalette(palette, pairs) {
  const sums = palette.map(() => [0, 0, 0, 0]);
  for (const [indices, dark] of pairs) {
    for (let i = 0; i < indices.length; i++) {
      const sum = sums[indices[i]];
      const c = dark[i];
      sum[0] += red(c);
      sum[1] += green(c);
      sum[2] += blue(c);
      sum[3]++;
    }
  }
  return sums.map(([r, g, b, n], i) => n ? [r, g, b].map((v) => Math.round(v / n)) : palette[i]);
}

class Bytes {
  constructor() {
    this.data = new Uint8Array(1 << 16);
    this.length = 0;
  }
  push(...bytes) { for (const byte of bytes) this.byte(byte); }
  byte(byte) {
    if (this.length === this.data.length) {
      const larger = new Uint8Array(2 * this.length);
      larger.set(this.data);
      this.data = larger;
    }
    this.data[this.length++] = byte;
  }
  short(v) { this.push(v & 0xFF, v >> 8); }
  text(text) { for (const c of text) this.byte(c.charCodeAt(0)); }
  /** Data in blocks of at most 255 bytes, with an empty one at the end. */
  blocks(bytes) {
    for (let i = 0; i < bytes.length; i += 255) {
      const block = bytes.subarray(i, i + 255);
      this.byte(block.length);
      for (const byte of block) this.byte(byte);
    }
    this.byte(0);
  }
}

/** The compression of GIF files, for numbers of 8 bits. */
function compress(indices) {
  const out = new Bytes();
  const CLEAR = 256, END = 257;
  // For a known sequence (as its code) and the next number: the code of the longer sequence.
  const next = new Uint16Array(4096 * 256);
  let code = END + 1, size = 9, bits = 0, held = 0;
  const write = (value) => {
    held |= value << bits;
    bits += size;
    while (bits >= 8) {
      out.byte(held & 0xFF);
      held >>>= 8;
      bits -= 8;
    }
  };
  write(CLEAR);
  let sequence = indices[0];
  for (let i = 1; i < indices.length; i++) {
    const index = indices[i];
    const key = sequence << 8 | index;
    if (next[key]) {
      sequence = next[key];
      continue;
    }
    write(sequence);
    if (code === 4096) {
      write(CLEAR);
      next.fill(0);
      [code, size] = [END + 1, 9];
    }
    else {
      if (code === 1 << size) size++;
      next[key] = code++;
    }
    sequence = index;
  }
  write(sequence);
  if (code === 1 << size && size < 12) size++;
  write(END);
  if (bits > 0) out.byte(held & 0xFF);
  return out.data.subarray(0, out.length);
}

export class GifWriter {
  /** dark is the palette for dark themes, or null. */
  constructor(width, height, palette, dark = null) {
    Object.assign(this, { width, height, before: null, lastDelay: -1 });
    const out = this.out = new Bytes();
    out.text("GIF89a");
    out.short(width);
    out.short(height);
    out.push(0xF7, 0, 0);  // 256 colours for all pictures
    const table = (colors) => Uint8Array.from({ length: 768 }, (_, i) => colors[Math.floor(i / 3)]?.[i % 3] ?? 0);
    for (const byte of table(palette)) out.byte(byte);
    out.push(0x21, 0xFF, 11);
    out.text("NETSCAPE2.0");
    out.push(3, 1, 0, 0, 0);  // again and again
    if (dark) {
      out.push(0x21, 0xFF, 11);
      out.text(DARK_NAME);
      out.blocks(table(dark));
    }
  }

  /** Adds a picture, as numbers of colours, that is shown for delay hundredths of a second. */
  add(indices, delay) {
    const { out, width, height, before } = this;
    let [left, top, right, bottom] = before ? [width, height, -1, -1] : [0, 0, width - 1, height - 1];
    if (before) {
      for (let y = 0, i = 0; y < height; y++) {
        for (let x = 0; x < width; x++, i++) {
          if (indices[i] === before[i]) continue;
          if (x < left) left = x;
          if (x > right) right = x;
          if (y < top) top = y;
          bottom = y;
        }
      }
      if (right < 0) {  // nothing has changed: the picture before is shown longer
        this.lastLength += delay;
        out.data[this.lastDelay] = this.lastLength & 0xFF;
        out.data[this.lastDelay + 1] = this.lastLength >> 8;
        return;
      }
    }
    const [w, h] = [right - left + 1, bottom - top + 1];
    const part = new Uint8Array(w * h);
    for (let y = 0, to = 0; y < h; y++) {
      for (let x = 0, from = (top + y) * width + left; x < w; x++, from++) part[to++] = before && before[from] === indices[from] ? SAME : indices[from];
    }
    out.push(0x21, 0xF9, 4, before ? 5 : 4);  // stays until the next one; with "as before"
    [this.lastDelay, this.lastLength] = [out.length, delay];
    out.short(delay);
    out.push(SAME, 0, 0x2C);
    for (const v of [left, top, w, h]) out.short(v);
    out.push(0, 8);
    out.blocks(compress(part));
    this.before = indices;
  }

  end() {
    this.out.byte(0x3B);
    return this.out.data.subarray(0, this.out.length);
  }
}

/** A GIF with its colours for dark themes in place of the others, or null when it has none. */
export function withDarkColors(gif) {
  const name = Uint8Array.from(DARK_NAME, (c) => c.charCodeAt(0));
  const at = 13 + 768 + 19;  // after the header, the colours and how often it is repeated
  if (gif.length < at + 14 + 772 || gif[at] !== 0x21 || gif[at + 1] !== 0xFF || name.some((byte, i) => gif[at + 3 + i] !== byte)) return null;
  const result = gif.slice();
  for (let i = 0, from = at + 14; i < 768; i++, from++) {
    if (i % 255 === 0) from++;  // the length of a block
    result[13 + i] = gif[from];
  }
  return result;
}
