// Copyright (c) 2026 Dmytro Prytula
// SPDX-License-Identifier: MIT

// What compiled formulas call. Undefined results are NaN.

const LANCZOS = [0.99999999999980993, 676.5203681218851, -1259.1392167224028, 771.32342877765313, -176.61502916214059,
  12.507343278686905, -0.13857109526572012, 9.9843695780195716e-6, 1.5056327351493116e-7];

export function gamma(x) {
  if (Number.isInteger(x)) {
    if (x <= 0) return NaN;
    if (x > 171) return Infinity;
    let product = 1;
    for (let i = 2; i < x; i++) product *= i;
    return product;
  }
  if (x < 0.5) return Math.PI / (Math.sin(Math.PI * x) * gamma(1 - x));
  if (x > 171.7) return Infinity;
  const z = x - 1;
  let sum = LANCZOS[0];
  for (let i = 1; i < 9; i++) sum += LANCZOS[i] / (z + i);
  const w = z + 7.5;
  return Math.sqrt(2 * Math.PI) * w ** ((z + 0.5) / 2) * Math.exp(-w) * w ** ((z + 0.5) / 2) * sum;
}

export const fact = (x) => gamma(x + 1);

export function erf(x) {
  if (Math.abs(x) > 6) return Math.sign(x);
  if (Math.abs(x) < 2.5) {  // power series
    let term = x;
    let sum = x;
    for (let n = 1; n < 100 && Math.abs(term) > 1e-17 * Math.abs(sum); n++) {
      term *= -x * x / n;
      sum += term / (2 * n + 1);
    }
    return 2 / Math.sqrt(Math.PI) * sum;
  }
  const a = Math.abs(x);  // continued fraction of erfc
  let f = 0;
  for (let n = 60; n > 0; n--) f = n / 2 / (a + f);
  return Math.sign(x) * (1 - Math.exp(-a * a) / Math.sqrt(Math.PI) / (a + f));
}

/** a^(p/q) for whole p and q: defined for negative a when q is odd, as (-8)^(1/3) = -2. */
export function ratPow(a, p, q) {
  if (a >= 0) return Math.pow(a, p / q);
  const divisor = gcd(p, q);
  if (Math.abs(q / divisor) % 2 === 0) return NaN;
  return (p / divisor % 2 === 0 ? 1 : -1) * Math.pow(-a, p / q);
}

export const root = (a, n) =>
  a < 0 && Number.isInteger(n) && Math.abs(n) % 2 === 1 ? -Math.pow(-a, 1 / n) : Math.pow(a, 1 / n);

export const mod = (a, b) => a - b * Math.floor(a / b);
export const log = (a, base) => Math.log(a) / Math.log(base);
export const eq = (a, b) => Math.abs(a - b) <= 1e-10 * Math.max(1, Math.abs(a), Math.abs(b));
export const round = (a, digits = 0) => Math.round(a * 10 ** digits) / 10 ** digits;

export function gcd(a, b) {
  if (!Number.isInteger(a) || !Number.isInteger(b)) return NaN;
  let [m, n] = [Math.abs(a), Math.abs(b)];
  while (n) [m, n] = [n, m % n];
  return m;
}
export const lcm = (a, b) => a === 0 || b === 0 ? 0 : Math.abs(a * b) / gcd(a, b);

export function nPr(n, r) {
  if (!Number.isInteger(n) || !Number.isInteger(r) || n < 0 || r < 0) return NaN;
  let product = 1;
  for (let i = 0; i < r && product; i++) product *= n - i;
  return product;
}

export function nCr(n, r) {
  if (!Number.isInteger(n) || !Number.isInteger(r) || n < 0) return NaN;
  if (r < 0 || r > n) return 0;
  let product = 1;
  for (let i = 1; i <= Math.min(r, n - r); i++) product = product * (n - i + 1) / i;
  return Math.round(product);
}

// ---- sums, derivatives, integrals ----------------------------------------------------------------------

const MAX_TERMS = 100_000;

export function accumulate(lo, hi, f, isProduct) {
  if (!Number.isInteger(lo) || !Number.isInteger(hi) || hi - lo > MAX_TERMS) return NaN;
  let result = isProduct ? 1 : 0;
  for (let n = lo; n <= hi; n++) {
    if (isProduct) result *= f(n);
    else result += f(n);
  }
  return result;
}

export function derivative(f, x, order, step) {
  if (order > 2) return derivative((s) => derivative(f, s, order - 2), x, 2, 3e-2);
  const h = step ?? (order === 1 ? 1e-3 : 5e-3);
  const [a, b, c, d] = [f(x - 2 * h), f(x - h), f(x + h), f(x + 2 * h)];
  const result = order === 1
    ? (a - 8 * b + 8 * c - d) / (12 * h)
    : (-a + 16 * b - 30 * f(x) + 16 * c - d) / (12 * h * h);
  if (!Number.isNaN(result) || h < 1e-4) return Number.isNaN(f(x)) ? NaN : result;
  return derivative(f, x, order, order === 1 ? 1e-5 : 9e-5);  // close to where f ends
}

const KRONROD = [
  [0.991455371120812639206854697526329, 0.022935322010529224963732008058970, 0],
  [0.949107912342758524526189684047851, 0.063092092629978553290700663189204, 0.129484966168869693270611432679082],
  [0.864864423359769072789712788640926, 0.104790010322250183839876322541518, 0],
  [0.741531185599394439863864773280788, 0.140653259715525918745189590510238, 0.279705391489276667901467771423780],
  [0.586087235467691130294144691693013, 0.169004726639267902826583426598550, 0],
  [0.405845151377397166906606412076961, 0.190350578064785409913256402421014, 0.381830050505118944950369775488975],
  [0.207784955007898467600689403773245, 0.204432940075298892414161999234649, 0],
  [0, 0.209482141084727828012999174891714, 0.417959183673469387755102040816327],
];

function gaussKronrod(f, a, b) {
  const center = (a + b) / 2;
  const half = (b - a) / 2;
  let kronrod = 0;
  let gauss = 0;
  for (const [node, k, g] of KRONROD) {
    const sum = node === 0 ? f(center) : f(center - half * node) + f(center + half * node);
    kronrod += k * sum;
    gauss += g * sum;
  }
  return { a, b, value: kronrod * half, error: Math.abs(kronrod - gauss) * Math.abs(half) };
}

/** The integral of f from a to b, each may be infinite; NaN when it does not converge. */
export function integrate(f, a, b) {
  if (Number.isNaN(a) || Number.isNaN(b)) return NaN;
  if (a === b) return 0;
  if (a > b) return -integrate(f, b, a);
  if (a === -Infinity && b === Infinity) return integrate(f, a, 0) + integrate(f, 0, b);
  // x = a + 1/v^4 - 1: far away is at v = 0, where numbers are the densest, and what falls as slowly as x^(-1.25) is smooth.
  const far = (v) => 1 / v ** 4 - 1;
  if (b === Infinity) return integrateTail((v) => 4 * f(a + far(v)) / v ** 5);
  if (a === -Infinity) return integrateTail((v) => 4 * f(b - far(v)) / v ** 5);
  return integrateFinite(f, a, b);
}

/**
 * From 0, which is infinitely far away, to 1. What falls like 1/x or slower has no integral; that has to be seen here, as such
 * a function may become 0 when its numbers get too large, and then the sum would look finite.
 */
function integrateTail(g) {
  const [near, far] = [1e-3, 1e-6].map((v) => Math.abs(v * g(v)));
  if (Number.isNaN(near + far) || far > 1e-9 && far > 0.5 * near) return NaN;
  return integrateFinite(g, 0, 1);
}

function integrateFinite(f, a, b) {
  const split = (count) => Array.from({ length: count }, (_, i) => gaussKronrod(f, a + (b - a) * i / count, a + (b - a) * (i + 1) / count));
  let parts = split(2);
  // Nothing at all: look closer, there may be a narrow peak in between, such as a normal distribution around 100.
  if (parts.every(({ value }) => Math.abs(value) < 1e-10)) parts = split(64);
  for (let n = 0; ; n++) {
    let total = 0;
    let error = 0;
    let worst = 0;
    for (let i = 0; i < parts.length; i++) {
      total += parts[i].value;
      error += parts[i].error;
      if (parts[i].error > parts[worst].error) worst = i;
    }
    if (!Number.isFinite(total)) return NaN;
    if (error <= Math.max(1e-13, 1e-11 * Math.abs(total))) return total;
    const part = parts[worst];
    const middle = (part.a + part.b) / 2;
    if (n >= 300 || middle === part.a || middle === part.b) return error <= 1e-6 * Math.max(1, Math.abs(total)) ? total : NaN;
    parts[worst] = gaussKronrod(f, part.a, middle);
    parts.push(gaussKronrod(f, middle, part.b));
  }
}

/** The p-norm of a column; p = 0 counts what is not 0. */
export function norm(p, ...v) {
  const sizes = v.map(Math.abs);
  if (p === 2) return Math.hypot(...sizes);
  if (p === Infinity) return Math.max(...sizes);
  if (p === 0) return sizes.filter((size) => size !== 0).length;
  if (!(p > 0)) return NaN;
  const largest = Math.max(...sizes);
  return largest === 0 ? 0 : largest * total(...sizes.map((size) => (size / largest) ** p)) ** (1 / p);
}

// ---- lists ---------------------------------------------------------------------------------------------

export const total = (...a) => a.reduce((sum, v) => sum + v, 0);
export const mean = (...a) => total(...a) / a.length;
export function median(...a) {
  const sorted = a.sort((m, n) => m - n);
  const middle = a.length >> 1;
  return a.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2;
}
export function variance(...a) {  // of a sample
  const m = mean(...a);
  return total(...a.map((v) => (v - m) ** 2)) / (a.length - 1);
}
export const stdev = (...a) => Math.sqrt(variance(...a));
