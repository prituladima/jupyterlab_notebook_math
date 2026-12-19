// Copyright (c) 2026 Dmytro Prytula
// SPDX-License-Identifier: MIT

// What deep learning is made of, for real numbers: activations, gradients, optimizers, probabilities and convolutions.
// Places are arrays of numbers here, and matrices arrays of rows.
import { erf } from "./functions.js";
import { inverse, determinant } from "./matrix.js";

// ---- activations ---------------------------------------------------------------------------------------

export const relu = (x) => Math.max(0, x);
export const sigmoid = (x) => x >= 0 ? 1 / (1 + Math.exp(-x)) : Math.exp(x) / (1 + Math.exp(x));
export const softplus = (x) => Math.max(0, x) + Math.log1p(Math.exp(-Math.abs(x)));
export const silu = (x) => x * sigmoid(x);
export const gelu = (x) => x * (1 + erf(x / Math.SQRT2)) / 2;

export function logsumexp(v) {
  const largest = Math.max(...v);
  return Number.isFinite(largest) ? largest + Math.log(v.reduce((sum, x) => sum + Math.exp(x - largest), 0)) : largest;
}

export function softmax(v, temperature = 1) {
  const scaled = v.map((x) => x / temperature);
  const largest = Math.max(...scaled);
  const weights = scaled.map((x) => Math.exp(x - largest));
  const sum = weights.reduce((a, b) => a + b, 0);
  return weights.map((w) => w / sum);
}

// ---- gradients -----------------------------------------------------------------------------------------

/** Without the rounding errors of a difference: v is known to so many digits, and not better than noise. */
function tidy(v, digits, noise) {
  if (!Number.isFinite(v)) return NaN;
  return Math.abs(v) < noise ? 0 : Number(v.toPrecision(digits));
}

const moved = (p, i, by) => p.with(i, p[i] + by);
const STEP = 1e-3;

/** How a function that gives an array changes with the number i of p. */
function slopes(f, p, i, h = STEP) {
  const [a, b, c, d] = [-2, -1, 1, 2].map((k) => f(moved(p, i, k * h)));
  return a.map((_, k) => (a[k] - 8 * b[k] + 8 * c[k] - d[k]) / (12 * h));
}

export function gradient(f, p) {
  const noise = 1e-11 * (1 + Math.abs(f(p)));
  return p.map((_, i) => tidy(slopes((q) => [f(q)], p, i)[0], 11, noise));
}

/** For each number that f gives a row, and for each number of p a column. */
export function jacobian(f, p) {
  const size = Math.max(...f(p).map(Math.abs));
  const columns = p.map((_, i) => slopes(f, p, i));
  return columns[0].map((_, k) => columns.map((column) => tidy(column[k], 11, 1e-11 * (1 + size))));
}

export function hessian(f, p) {
  const h = 1e-2;
  const noise = 1e-9 * (1 + Math.abs(f(p)));
  const [near, next, far] = [1.5, -0.15, 1 / 90];  // of the sixth order
  const second = (g) => {  // of a function of one number at 0
    const at = (k) => g(k * h) + g(-k * h);
    return (-49 / 18 * g(0) + near * at(1) + next * at(2) + far * at(3)) / (h * h);
  };
  const result = p.map(() => p.map(() => 0));
  p.forEach((_, i) => { result[i][i] = second((s) => f(moved(p, i, s))); });
  for (let i = 0; i < p.length; i++) {
    for (let j = 0; j < i; j++) {  // along the diagonal between both: f_uu = f_ii + 2 f_ij + f_jj
      const along = second((s) => f(moved(moved(p, i, s), j, s)));
      result[i][j] = result[j][i] = (along - result[i][i] - result[j][j]) / 2;
    }
  }
  return result.map((row) => row.map((v) => tidy(v, 8, noise)));
}

// ---- optimizers ----------------------------------------------------------------------------------------

/** p and what follows from it, n times; shorter when it leaves everything that can be drawn. */
export function iterate(next, p, n) {
  const states = [p];
  for (let k = 0; k < n; k++) {
    const state = next(states.at(-1), k);
    if (!state.every((v) => Math.abs(v) < 1e12)) break;
    states.push(state);
  }
  return states;
}

export const descent = (f, p, rate, n) => iterate((q) => {
  const g = gradient(f, q);
  return q.map((v, i) => v - rate * g[i]);
}, p, n);

export function momentum(f, p, rate, keep, n) {
  let velocity = p.map(() => 0);
  return iterate((q) => {
    const g = gradient(f, q);
    velocity = velocity.map((v, i) => keep * v + g[i]);
    return q.map((v, i) => v - rate * velocity[i]);
  }, p, n);
}

/** With the usual 0.9, 0.999 and 1e-8. */
export function adam(f, p, rate, n) {
  const [keepMean, keepSquare] = [0.9, 0.999];
  let mean = p.map(() => 0);
  let square = p.map(() => 0);
  return iterate((q, k) => {
    const g = gradient(f, q);
    mean = mean.map((v, i) => keepMean * v + (1 - keepMean) * g[i]);
    square = square.map((v, i) => keepSquare * v + (1 - keepSquare) * g[i] ** 2);
    const [a, b] = [1 - keepMean ** (k + 1), 1 - keepSquare ** (k + 1)];
    return q.map((v, i) => v - rate * (mean[i] / a) / (Math.sqrt(square[i] / b) + 1e-8));
  }, p, n);
}

// ---- probabilities -------------------------------------------------------------------------------------

/** mulberry32: the same numbers for the same seed, everywhere. */
function uniform(seed) {
  let state = Math.floor(seed * 1000003) >>> 0;
  return () => {
    state = state + 0x6D2B79F5 >>> 0;
    let t = state;
    t = Math.imul(t ^ t >>> 15, t | 1);
    t ^= t + Math.imul(t ^ t >>> 7, t | 61);
    return ((t ^ t >>> 14) >>> 0) / 4294967296;
  };
}

export function randomNormal(rows, columns, seed) {
  const next = uniform(seed);
  return Array.from({ length: rows }, () => Array.from({ length: columns }, () => Math.sqrt(-2 * Math.log(1 - next())) * Math.cos(2 * Math.PI * next())));
}

/** The density of a normal distribution; variance is the square of its width. */
export const gauss = (x, mean, variance) => variance > 0 ? Math.exp(-((x - mean) ** 2) / (2 * variance)) / Math.sqrt(2 * Math.PI * variance) : NaN;

let lastCovariance = null;
let lastParts = null;

/** The same for columns; covariance is a matrix. */
export function gaussOf(x, mean, covariance) {
  if (!lastCovariance || lastCovariance.length !== covariance.length || covariance.some((row, i) => row.some((v, j) => v !== lastCovariance[i][j]))) {
    const size = determinant(covariance);
    lastCovariance = covariance;
    lastParts = { inverted: inverse(covariance), factor: size > 0 ? 1 / Math.sqrt((2 * Math.PI) ** x.length * size) : NaN };
  }
  const { inverted, factor } = lastParts;
  const d = x.map((v, i) => v - mean[i]);
  return factor * Math.exp(-inverted.reduce((sum, row, i) => sum + d[i] * row.reduce((s, v, j) => s + v * d[j], 0), 0) / 2);
}

const isDistribution = (p) => p.every((v) => v >= 0);

/** In nats: with the natural logarithm. */
export const crossentropy = (p, q) => isDistribution(p) && isDistribution(q) ? p.reduce((sum, v, i) => v === 0 ? sum : sum - v * Math.log(q[i]), 0) : NaN;
export const entropy = (p) => crossentropy(p, p);
export const divergence = (p, q) => {
  const result = crossentropy(p, q) - entropy(p);
  return Math.abs(result) < 1e-15 ? 0 : result;
};

// ---- convolution ---------------------------------------------------------------------------------------

export const convolvedSize = (size, kernel, stride, padding) => Math.floor((size + 2 * padding - kernel) / stride) + 1;

/** As in deep learning: the kernel is not turned around. */
export function convolution(a, kernel, stride, padding) {
  const [rows, columns] = [convolvedSize(a.length, kernel.length, stride, a.length === 1 && kernel.length === 1 ? 0 : padding),
    convolvedSize(a[0].length, kernel[0].length, stride, a[0].length === 1 && kernel[0].length === 1 ? 0 : padding)];
  const [top, left] = [a.length === 1 && kernel.length === 1 ? 0 : padding, a[0].length === 1 && kernel[0].length === 1 ? 0 : padding];
  return Array.from({ length: rows }, (_, i) => Array.from({ length: columns }, (_, j) =>
    kernel.reduce((sum, row, k) => sum + row.reduce((s, w, m) => s + w * (a[i * stride + k - top]?.[j * stride + m - left] ?? 0), 0), 0)));
}
