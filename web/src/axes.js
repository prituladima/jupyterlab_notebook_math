// Copyright (c) 2026 Dmytro Prytula
// SPDX-License-Identifier: MIT

// What the axes of the plane and of space have in common: normal or logarithmic, and where their lines and numbers are.
// A view has log, the names of its logarithmic axes such as "xz", and stepx, stepy, stepz: what the user has set for the
// distance between numbers. On a logarithmic axis places are powers of ten, 2 for 100, also in the view; and a step is a
// factor: 10 is for 1, 10, 100.

export const isLog = (view, axis) => view.log?.includes(axis) ?? false;
export const toPlace = (v, log) => log ? Math.log10(v) : v;
export const fromPlace = (place, log) => log ? 10 ** place : place;

/** The places from where to where an axis reaches after it has become logarithmic, or normal. */
export function changeScale([min, max], log) {
  if (log) {
    const high = max > 0 ? max : 10;
    return [Math.log10(min > 0 ? min : high / 1000), Math.log10(high)];
  }
  const [low, high] = [10 ** Math.max(-300, min), 10 ** Math.min(300, max)];
  return [high / low > 999 ? -high : low, high];
}

/** The distance between labelled lines: 1, 2 or 5 times a power of ten; and how many parts to divide it into. */
export function tick(unitsPerPixel, wanted = 85) {
  const raw = unitsPerPixel * wanted;
  const power = 10 ** Math.floor(Math.log10(raw));
  const digit = raw / power;
  if (digit < 1.5) return [power, 5];
  if (digit < 3.5) return [2 * power, 4];
  return digit < 7.5 ? [5 * power, 5] : [10 * power, 5];
}

const superscript = (n) => [...String(n)].map((c) => "⁰¹²³⁴⁵⁶⁷⁸⁹"[c] ?? "⁻").join("");

export function label(v, step) {
  if (Math.abs(v) < step / 1e6) return "0";
  if (Math.abs(v) >= 1e6 || step < 1e-5) {
    const [digits, exponent] = Number(v.toPrecision(8)).toExponential().split("e");
    return `${digits}×10${superscript(Number(exponent))}`.replace("-", "−");
  }
  return String(Number(v.toFixed(Math.max(0, -Math.floor(Math.log10(step)) + 1)))).replace("-", "−");
}

/** A number on a logarithmic axis. */
function logLabel(v) {
  const exponent = Math.log10(v);
  if (Math.abs(exponent) > 4.5 && Math.abs(exponent - Math.round(exponent)) < 1e-9) return `10${superscript(Math.round(exponent))}`;
  return label(Number(v.toPrecision(4)), v / 1000);
}

const gcd = (a, b) => b ? gcd(b, a % b) : a;

/** [n, d] if v is nπ/d with small numbers, otherwise null. */
export function partOfPi(v) {
  for (let d = 1; d <= 12; d++) {
    const n = v / Math.PI * d;
    if (Math.abs(n) > 0.5 && Math.abs(n) < 1000 && Math.abs(n - Math.round(n)) < 1e-6) return [Math.round(n), d];
  }
  return null;
}

/** nπ/d in its shortest form. */
export function piLabel(n, d) {
  if (n === 0) return "0";
  const common = gcd(Math.abs(n), d);
  const [top, bottom] = [Math.abs(n) / common, d / common];
  return `${n < 0 ? "−" : ""}${top === 1 ? "" : top}π${bottom === 1 ? "" : `/${bottom}`}`;
}

/** What the user has typed: 5, -0.5, 1e6, 1/3, pi, 2π, 3pi/4; NaN for anything else. */
export function readNumber(text) {
  const match = /^\s*([+−-]?)\s*(\d*\.?\d*(?:e[+-]?\d+)?)\s*\*?\s*(π|pi)?\s*(?:\/\s*(\d+\.?\d*))?\s*$/i.exec(text);
  if (!match || !match[2] && !match[3]) return NaN;
  return (match[1] && match[1] !== "+" ? -1 : 1) * Number(match[2] || 1) * (match[3] ? Math.PI : 1) / Number(match[4] ?? 1);
}

/**
 * The lines and numbers of an axis between two places: {lines: [{at, isMajor}], labels: [{at, text, i, isZero}], every, size}.
 * wanted is the distance between numbers in the same pixels as length. When there is too little room for all the numbers,
 * those with i divisible by one of every remain; see thin. size is the distance between numbers of a normal axis.
 */
export function axisTicks([min, max], { log = false, step }, length, wanted) {
  const perPixel = (max - min) / length;
  const isRoomFor = (distance) => distance >= perPixel * wanted / 17;  // 5 pixels on the plane
  const lines = [];
  const labels = [];
  const each = (from, to, distance, use) => {
    for (let i = Math.ceil(from / distance - 1e-9); i * distance <= to + distance * 1e-9; i++) use(i === 0 ? 0 : i);
  };
  const every = [1, 2, 5, 10, 20, 50, 100, 200];

  if (!log) {
    let [size, parts] = tick(perPixel, wanted);
    let write = (i) => label(i * size, size);
    if (step > 0 && isRoomFor(step)) {
      const pi = partOfPi(step);
      size = pi ? pi[0] * Math.PI / pi[1] : step;
      write = pi ? (i) => piLabel(i * pi[0], pi[1]) : (i) => label(i * size, size / 1000);
      const digit = Number((step / 10 ** Math.floor(Math.log10(step) + 1e-9)).toFixed(6));
      parts = size < perPixel * wanted / 2 ? 1 : pi ? 4 : { 1: 5, 2: 4, 3: 3, 5: 5, 2.5: 5 }[digit] ?? 4;
    }
    if (parts > 1) each(min, max, size / parts, (i) => { if (i % parts) lines.push({ at: i * size / parts, isMajor: false }); });
    each(min, max, size, (i) => {
      lines.push({ at: i * size, isMajor: true });
      labels.push({ at: i * size, text: write(i), i, isZero: i === 0 });
    });
    return { lines, labels, every, size };
  }

  if (step > 1 && isRoomFor(Math.log10(step))) {
    const size = Math.log10(step);
    each(min, max, size, (i) => {
      lines.push({ at: i * size, isMajor: true });
      labels.push({ at: i * size, text: logLabel(step ** i), i });
    });
    return { lines, labels, every };
  }
  if (max - min < 0.5) {  // so close that it is nearly a normal axis
    const [low, high] = [10 ** min, 10 ** max];
    const [size, parts] = tick((high - low) / length, wanted * 1.4);
    each(low, high, size / parts, (i) => { if (i % parts) lines.push({ at: Math.log10(i * size / parts), isMajor: false }); });
    each(low, high, size, (i) => {
      lines.push({ at: Math.log10(i * size), isMajor: true });
      labels.push({ at: Math.log10(i * size), text: label(i * size, size), i });
    });
    return { lines, labels, every };
  }
  const room = 1 / perPixel / wanted;  // numbers for each power of ten
  if (room >= 0.9) {
    each(Math.floor(min), max, 1, (power) => {
      for (let digit = 1; digit < 10; digit++) {
        const at = power + Math.log10(digit);
        if (at < min - 1e-9 || at > max + 1e-9) continue;
        lines.push({ at, isMajor: digit === 1 });
        const i = [1, 2, 5].indexOf(digit);
        if (room >= 2 ? i >= 0 : i === 0) labels.push({ at, text: logLabel(Number(`${digit}e${power}`)), i: 3 * power + i });
      }
    });
    return { lines, labels, every: [1, 3, 6, 15, 30, 60, 150, 300] };
  }
  const size = every.find((n) => n * room >= 0.6) ?? 500;
  each(min, max, size, (i) => {
    lines.push({ at: i * size, isMajor: true });
    labels.push({ at: i * size, text: logLabel(Number(`1e${i * size}`)), i });
  });
  return { lines, labels, every };
}

/** The numbers that there is room for, if each needs so much on a scale where places are scale apart. */
export function thin({ labels, every }, scale, needed) {
  for (const n of every) {
    const left = labels.filter(({ i }) => i % n === 0);
    if (left.every(({ at }, k) => k === 0 || (at - left[k - 1].at) * scale >= needed * 0.999)) return left;
  }
  return [];
}
