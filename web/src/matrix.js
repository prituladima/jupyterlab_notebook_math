// Copyright (c) 2026 Dmytro Prytula
// SPDX-License-Identifier: MIT

// Matrices as arrays of rows. The entries may be complex, see complex.js.
import { Complex, abs, add, conj, div, mul, neg, re, im, sqrt, sub } from "./complex.js";

export const identity = (n) => Array.from({ length: n }, (_, i) => Array.from({ length: n }, (_, j) => i === j ? 1 : 0));

export const product = (a, b) => a.map((row) => b[0].map((_, j) => row.reduce((sum, v, k) => add(sum, mul(v, b[k][j])), 0)));

/** Gaussian elimination: the reduced matrix, its rank, and the determinant if it is square. */
function reduce(matrix, columns = matrix[0].length) {
  const rows = matrix.map((row) => [...row]);
  const size = Math.max(...rows.flat().map(abs));
  let determinant = 1;
  let rank = 0;
  for (let c = 0; c < columns && rank < rows.length; c++) {
    let pivot = rank;
    for (let i = rank + 1; i < rows.length; i++) if (abs(rows[i][c]) > abs(rows[pivot][c])) pivot = i;
    if (!(abs(rows[pivot][c]) > 1e-13 * size)) {
      for (let i = rank; i < rows.length; i++) rows[i][c] = 0;
      continue;
    }
    if (pivot !== rank) {
      [rows[rank], rows[pivot]] = [rows[pivot], rows[rank]];
      determinant = neg(determinant);
    }
    const value = rows[rank][c];
    determinant = mul(determinant, value);
    rows[rank] = rows[rank].map((v) => div(v, value));
    for (let i = 0; i < rows.length; i++) {
      if (i === rank) continue;
      const factor = rows[i][c];
      rows[i] = rows[i].map((v, k) => k === c ? 0 : sub(v, mul(factor, rows[rank][k])));
    }
    rank++;
  }
  return { rows, rank, determinant: rank === rows.length ? determinant : 0 };
}

const defined = (matrix) => matrix.flat().every((v) => Number.isFinite(re(v)) && Number.isFinite(im(v)));

export const rref = (matrix) => defined(matrix) ? reduce(matrix).rows : matrix.map((row) => row.map(() => NaN));
export const rank = (matrix) => defined(matrix) ? reduce(matrix).rank : NaN;

export function determinant(matrix) {
  if (!defined(matrix)) return NaN;
  if (matrix.length === 1) return matrix[0][0];
  if (matrix.length === 2) return sub(mul(matrix[0][0], matrix[1][1]), mul(matrix[0][1], matrix[1][0]));
  const result = reduce(matrix).determinant;
  // Whole numbers have a whole determinant: without the rounding errors of the divisions.
  const whole = matrix.flat().every(Number.isInteger) && Math.abs(result) < 1e9;
  return whole ? Math.round(result) : result;
}

/** NaNs when there is no inverse. */
export function inverse(matrix) {
  const n = matrix.length;
  const unit = identity(n);
  const { rows, rank: found } = defined(matrix) ? reduce(matrix.map((row, i) => [...row, ...unit[i]]), n) : { rank: -1 };
  return found === n ? rows.map((row) => row.slice(n)) : matrix.map((row) => row.map(() => NaN));
}

export function power(matrix, n) {
  if (!Number.isInteger(n) || Math.abs(n) > 1000) return matrix.map((row) => row.map(() => NaN));
  let result = identity(matrix.length);
  let factor = n < 0 ? inverse(matrix) : matrix;
  for (let k = Math.abs(n); k > 0; k = Math.floor(k / 2)) {
    if (k % 2) result = product(result, factor);
    factor = product(factor, factor);
  }
  return result;
}

let lastExponent = null;
let lastPower = null;

/** e to the power of a matrix: its series for a small part of it, which is then squared as often as needed. */
export function exp(matrix) {
  // For a curve each entry of the result is asked for on its own, with the same matrix.
  if (lastExponent?.length === matrix.length && matrix.every((row, i) => row.every((v, j) => v === lastExponent[i][j]))) return lastPower;
  const size = Math.max(...matrix.map((row) => row.reduce((sum, v) => sum + abs(v), 0)));
  if (!Number.isFinite(size) || size > 1e6) return matrix.map((row) => row.map(() => NaN));
  const squarings = Math.max(0, Math.ceil(Math.log2(size * 4)));
  const small = matrix.map((row) => row.map((v) => div(v, 2 ** squarings)));
  let result = identity(matrix.length);
  let term = result;
  for (let n = 1; n <= 16; n++) {
    term = product(term, small).map((row) => row.map((v) => div(v, n)));
    result = result.map((row, i) => row.map((v, j) => add(v, term[i][j])));
  }
  for (let n = 0; n < squarings; n++) result = product(result, result);
  [lastExponent, lastPower] = [matrix, result];
  return result;
}

/** The eigenvalues, each as often as it occurs, by QR steps with shifts. */
export function eigenvalues(matrix) {
  if (!defined(matrix)) return matrix.map(() => NaN);
  const scale = Math.max(...matrix.flat().map(abs), 1e-300);
  const found = [];
  let a = matrix.map((row) => [...row]);
  for (let step = 0; a.length > 1 && step < 5000; step++) {
    const n = a.length;
    if (a[n - 1].slice(0, n - 1).every((v) => abs(v) <= 1e-15 * scale)) {
      found.push(a[n - 1][n - 1]);
      a = a.slice(0, n - 1).map((row) => row.slice(0, n - 1));
      continue;
    }
    // The eigenvalue of the last 2x2 block that is the closest to its corner; now and then something else, against cycles.
    const [p, q, r, s] = [a[n - 2][n - 2], a[n - 2][n - 1], a[n - 1][n - 2], a[n - 1][n - 1]];
    const half = div(sub(p, s), 2);
    const square = sqrt(add(mul(half, half), mul(q, r)));
    const [one, two] = [add(add(s, half), square), sub(add(s, half), square)];
    let shift = abs(sub(one, s)) < abs(sub(two, s)) ? one : two;
    if (step % 11 === 10) shift = add(shift, new Complex(abs(r) * 0.7, abs(r) * 0.4));
    const shifted = a.map((row, i) => row.map((v, j) => i === j ? sub(v, shift) : v));
    const { q: unitary, r: triangle } = orthogonalize(shifted);
    a = product(triangle, unitary).map((row, i) => row.map((v, j) => i === j ? add(v, shift) : v));
  }
  if (a.length > 1) return matrix.map(() => NaN);
  found.push(a[0][0]);
  const digits = (v) => Math.abs(v) < 1e-9 * scale ? 0 : Number(v.toPrecision(9));
  return found.map((v) => im(v) === 0 || Math.abs(im(v)) < 1e-9 * scale ? digits(re(v)) : new Complex(digits(re(v)), digits(im(v))))
    .sort((v, w) => re(v) - re(w) || im(v) - im(w));
}

/** matrix = q r with the columns of q at right angles, by Gram-Schmidt done twice. */
function orthogonalize(matrix) {
  const n = matrix.length;
  const columns = [];
  const r = matrix.map((row) => row.map(() => 0));
  for (let j = 0; j < n; j++) {
    let v = matrix.map((row) => row[j]);
    const before = Math.hypot(...v.map(abs));
    for (let pass = 0; pass < 2; pass++) {
      for (let k = 0; k < j; k++) {
        const along = columns[k].reduce((sum, c, i) => add(sum, mul(conj(c), v[i])), 0);
        r[k][j] = add(r[k][j], along);
        v = v.map((value, i) => sub(value, mul(along, columns[k][i])));
      }
    }
    let length = Math.hypot(...v.map(abs));
    if (length <= 1e-14 * before || length === 0) {  // any direction that is at right angles to the others
      length = 0;
      for (let e = 0; e < n; e++) {
        let w = matrix.map((_, i) => i === e ? 1 : 0);
        for (let pass = 0; pass < 2; pass++) {
          for (const column of columns) {
            const along = column.reduce((sum, c, i) => add(sum, mul(conj(c), w[i])), 0);
            w = w.map((value, i) => sub(value, mul(along, column[i])));
          }
        }
        const size = Math.hypot(...w.map(abs));
        if (size > 0.5 / Math.sqrt(n)) {
          v = w.map((value) => div(value, size));
          break;
        }
      }
    }
    else v = v.map((value) => div(value, length));
    r[j][j] = length;
    columns.push(v);
  }
  return { q: matrix.map((_, i) => columns.map((column) => column[i])), r };
}

// ---- factorizations, of real matrices ----------------------------------------------------------------------

const transposed = (a) => a[0].map((_, j) => a.map((row) => row[j]));
const inner = (v, w) => v.reduce((sum, x, i) => sum + x * w[i], 0);
const nothing = (rows, columns) => Array.from({ length: rows }, () => Array(columns).fill(NaN));
const isReal = (matrix) => defined(matrix) && matrix.flat().every((v) => im(v) === 0);

/** Columns of length 1 at right angles to the given ones, until there are count of them. */
function completed(columns, size, count) {
  const result = [...columns];
  for (let e = 0; e < size && result.length < count; e++) {
    let v = Array.from({ length: size }, (_, i) => i === e ? 1 : 0);
    for (let pass = 0; pass < 2; pass++) for (const c of result) {
      const along = inner(c, v);
      v = v.map((x, i) => x - along * c[i]);
    }
    const length = Math.hypot(...v);
    if (length > 0.1 / Math.sqrt(size)) result.push(v.map((x) => x / length));
  }
  return result;
}

/**
 * matrix = u · diagonal of s · v transposed, with the singular values s from the largest on, by turning pairs of columns until
 * all are at right angles (Jacobi). u and v have as many columns as there are singular values.
 */
export function svd(matrix) {
  const [m, n] = [matrix.length, matrix[0].length];
  if (!isReal(matrix)) return { u: nothing(m, Math.min(m, n)), s: Array(Math.min(m, n)).fill(NaN), v: nothing(n, Math.min(m, n)) };
  if (m < n) {
    const { u, s, v } = svd(transposed(matrix));
    return { u: v, s, v: u };
  }
  const columns = transposed(matrix);
  const turns = identity(n);  // the columns of v
  for (let sweep = 0, isDone = false; sweep < 60 && !isDone; sweep++) {
    isDone = true;
    for (let i = 0; i < n; i++) {
      for (let j = i + 1; j < n; j++) {
        const [a, b, c] = [inner(columns[i], columns[i]), inner(columns[j], columns[j]), inner(columns[i], columns[j])];
        if (Math.abs(c) <= 1e-16 * Math.sqrt(a * b) || c === 0) continue;
        isDone = false;
        const slope = (b - a) / (2 * c);
        const tan = (slope < 0 ? -1 : 1) / (Math.abs(slope) + Math.hypot(1, slope));
        const cos = 1 / Math.hypot(1, tan);
        for (const set of [columns, turns]) {
          const [x, y] = [set[i], set[j]];
          set[i] = x.map((v, k) => cos * (v - tan * y[k]));
          set[j] = x.map((v, k) => cos * (tan * v + y[k]));
        }
      }
    }
  }
  const order = columns.map((column, i) => [Math.hypot(...column), i]).sort((a, b) => b[0] - a[0]);
  const largest = order[0][0];
  const s = order.map(([size]) => size <= 1e-15 * largest ? 0 : size);
  // The sign of a pair is free: the largest number in a column of v is positive.
  const signs = order.map(([, i]) => Math.sign(turns[i].reduce((a, b) => Math.abs(b) > Math.abs(a) + 1e-12 ? b : a)) || 1);
  const u = completed(order.filter((_, k) => s[k] > 0).map(([size, i], k) => columns[i].map((x) => signs[k] * x / size)), m, n);
  return { u: transposed(u), s, v: transposed(order.map(([, i], k) => turns[i].map((x) => signs[k] * x))) };
}

/** From the largest on; also of complex matrices. */
export function singularValues(matrix) {
  if (!defined(matrix)) return [NaN];
  if (!isReal(matrix)) {  // the real matrix [[Re, -Im], [Im, Re]] has each of them twice
    const real = [...matrix.map((row) => [...row.map(re), ...row.map((v) => -im(v))]), ...matrix.map((row) => [...row.map(im), ...row.map(re)])];
    return svd(real).s.filter((_, i) => i % 2 === 0);
  }
  return svd(matrix).s;
}

export function pseudoinverse(matrix) {
  const { u, s, v } = svd(matrix);
  const least = 1e-13 * Math.max(matrix.length, matrix[0].length) * s[0];
  return v.map((row) => u.map((other) => row.reduce((sum, x, k) => s[k] > least ? sum + x * other[k] / s[k] : sum, Number.isNaN(s[0]) ? NaN : 0)));
}

/** The closest matrix of a rank, such as LoRA looks for. */
export function lowRank(matrix, rank) {
  const { u, s, v } = svd(matrix);
  return u.map((row) => v.map((other) => row.reduce((sum, x, k) => k < rank ? sum + x * s[k] * other[k] : sum, 0)));
}

export function condition(matrix) {
  const s = singularValues(matrix);
  return s.at(-1) === 0 ? Infinity : s[0] / s.at(-1);
}

/** matrix = q r: the columns of q have the length 1 and right angles, and r is 0 below its diagonal, which is not negative. */
export function qr(matrix) {
  const [m, count] = [matrix.length, Math.min(matrix.length, matrix[0].length)];
  if (!isReal(matrix)) return { q: nothing(m, count), r: nothing(count, matrix[0].length) };
  let columns = [];
  const given = transposed(matrix);
  for (const column of given) {
    if (columns.length === count) break;
    let v = column;
    for (let pass = 0; pass < 2; pass++) for (const c of columns) {
      const along = inner(c, v);
      v = v.map((x, i) => x - along * c[i]);
    }
    const length = Math.hypot(...v);
    columns = length > 1e-13 * Math.hypot(...column) ? [...columns, v.map((x) => x / length)] : completed(columns, m, columns.length + 1);
  }
  const size = Math.max(...matrix.flat().map(Math.abs));
  const r = columns.map((c, i) => given.map((column, j) => {
    const v = inner(c, column);
    return j < i || Math.abs(v) < 1e-15 * size ? 0 : v;
  }));
  return { q: transposed(columns), r };
}

const isSymmetric = (matrix) => {
  const size = Math.max(...matrix.flat().map(Math.abs));
  return matrix.every((row, i) => row.every((v, j) => Math.abs(v - matrix[j][i]) <= 1e-12 * size));
};

/** matrix = l · l transposed, with l 0 above its diagonal; NaNs when there is none. */
export function cholesky(matrix) {
  const n = matrix.length;
  if (!isReal(matrix) || !isSymmetric(matrix)) return nothing(n, n);
  const l = matrix.map((row) => row.map(() => 0));
  for (let i = 0; i < n; i++) {
    for (let j = 0; j <= i; j++) {
      const rest = matrix[i][j] - inner(l[i].slice(0, j), l[j].slice(0, j));
      if (i === j && !(rest > 0)) return nothing(n, n);
      l[i][j] = i === j ? Math.sqrt(rest) : rest / l[j][j];
    }
  }
  return l;
}

/** Of a symmetric matrix: {values, columns}, from the smallest value on; the columns have the length 1 and right angles (Jacobi). */
function symmetricEigen(matrix) {
  const a = matrix.map((row) => [...row]);
  const n = a.length;
  const columns = identity(n);
  const size = Math.hypot(...matrix.flat());
  for (let sweep = 0; sweep < 60; sweep++) {
    let rest = 0;
    for (let i = 0; i < n; i++) for (let j = 0; j < i; j++) rest = Math.max(rest, Math.abs(a[i][j]));
    if (rest <= 1e-17 * size) break;
    for (let i = 0; i < n; i++) {
      for (let j = i + 1; j < n; j++) {
        if (a[i][j] === 0) continue;
        const slope = (a[j][j] - a[i][i]) / (2 * a[i][j]);
        const tan = (slope < 0 ? -1 : 1) / (Math.abs(slope) + Math.hypot(1, slope));
        const [cos, sin] = [1 / Math.hypot(1, tan), tan / Math.hypot(1, tan)];
        for (let k = 0; k < n; k++) [a[k][i], a[k][j]] = [cos * a[k][i] - sin * a[k][j], sin * a[k][i] + cos * a[k][j]];
        for (let k = 0; k < n; k++) [a[i][k], a[j][k]] = [cos * a[i][k] - sin * a[j][k], sin * a[i][k] + cos * a[j][k]];
        const [x, y] = [columns[i], columns[j]];
        columns[i] = x.map((v, k) => cos * v - sin * y[k]);
        columns[j] = x.map((v, k) => sin * v + cos * y[k]);
      }
    }
  }
  const order = a.map((row, i) => [row[i], i]).sort((p, q) => p[0] - q[0]);
  return { values: order.map(([v]) => Math.abs(v) < 1e-15 * size ? 0 : v), columns: order.map(([, i]) => columns[i]) };
}

/** A function of a symmetric matrix: the same one of its eigenvalues. */
function ofSymmetric(matrix, f) {
  const { values, columns } = symmetricEigen(matrix);
  const largest = Math.max(...values.map(Math.abs));
  const results = values.map((v) => f(v < 0 && v > -1e-13 * largest ? 0 : v));
  return matrix.map((_, i) => matrix.map((_, j) => columns.reduce((sum, c, k) => sum + c[i] * c[j] * results[k], 0)));
}

const difference = (a, b) => Math.max(...a.flatMap((row, i) => row.map((v, j) => abs(sub(v, b[i][j])))));

/** The matrix whose square is the given one, with a positive real part; NaNs when there is none. */
export function root(matrix) {
  const n = matrix.length;
  if (!defined(matrix)) return nothing(n, n);
  if (isReal(matrix) && isSymmetric(matrix)) {
    const result = ofSymmetric(matrix, Math.sqrt);
    if (defined(result)) return result;
  }
  let [y, z] = [matrix, identity(n)];  // Denman and Beavers
  for (let step = 0; step < 60; step++) {
    const [a, b] = [inverse(z), inverse(y)];
    const next = y.map((row, i) => row.map((v, j) => div(add(v, a[i][j]), 2)));
    z = z.map((row, i) => row.map((v, j) => div(add(v, b[i][j]), 2)));
    const change = difference(next, y);
    y = next;
    if (!defined(y) || change <= 1e-15 * Math.max(...y.flat().map(abs))) break;
  }
  return defined(y) && difference(product(y, y), matrix) <= 1e-8 * Math.max(...matrix.flat().map(abs)) ? y : nothing(n, n);
}

/** The matrix that the exponential function makes the given one of; NaNs when there is none. */
export function logarithm(matrix) {
  const n = matrix.length;
  if (!defined(matrix)) return nothing(n, n);
  if (isReal(matrix) && isSymmetric(matrix)) {
    const result = ofSymmetric(matrix, (v) => v > 0 ? Math.log(v) : NaN);
    if (defined(result)) return result;
  }
  const unit = identity(n);
  let near = matrix;
  let roots = 0;
  while (difference(near, unit) > 0.1) {
    if (++roots > 40) return nothing(n, n);
    near = root(near);
    if (!defined(near)) return near;
  }
  // ln x = 2 (w + w^3/3 + w^5/5 + ...) with w = (x - 1) / (x + 1)
  const w = product(near.map((row, i) => row.map((v, j) => sub(v, unit[i][j]))), inverse(near.map((row, i) => row.map((v, j) => add(v, unit[i][j])))));
  const square = product(w, w);
  let [sum, term] = [w, w];
  for (let k = 3; k < 40; k += 2) {
    term = product(term, square);
    sum = sum.map((row, i) => row.map((v, j) => add(v, div(term[i][j], k))));
  }
  return sum.map((row) => row.map((v) => mul(v, 2 ** (roots + 1))));
}

let lastBase = null;
let lastLogarithm = null;

/** For the curve of A^t: the same logarithm for each of its points. */
function rememberedLogarithm(matrix) {
  if (lastBase?.length !== matrix.length || matrix.some((row, i) => row.some((v, j) => v !== lastBase[i][j]))) {
    [lastBase, lastLogarithm] = [matrix, logarithm(matrix)];
  }
  return lastLogarithm;
}

/** Any power: a whole number by multiplying, others by the eigenvalues or the logarithm. */
export function anyPower(matrix, n) {
  if (Number.isInteger(n) || !Number.isFinite(n)) return power(matrix, n);
  if (isReal(matrix) && defined(matrix) && isSymmetric(matrix)) {
    const result = ofSymmetric(matrix, (v) => v === 0 && n < 0 ? NaN : v ** n);
    if (defined(result)) return result;
  }
  if (n * 2 % 1 === 0) return product(power(matrix, Math.floor(n)), root(matrix));
  return exp(rememberedLogarithm(matrix).map((row) => row.map((v) => mul(v, n))));
}

/**
 * Columns of length 1 that the matrix only stretches, in the order of eigenvalues(); of a symmetric matrix at right angles. A
 * column of NaNs is where there are fewer of them than eigenvalues.
 */
export function eigenvectors(matrix) {
  const n = matrix.length;
  if (!defined(matrix)) return nothing(n, n);
  const upright = (v) => {  // its largest number is positive
    const largest = v.reduce((a, b) => abs(b) > abs(a) + 1e-9 ? b : a);
    const turn = div(conj(largest), abs(largest));
    return v.map((x) => mul(x, turn)).map((x) => abs(x) < 1e-14 ? 0 : Math.abs(im(x)) < 1e-12 ? re(x) : x);
  };
  if (isReal(matrix) && isSymmetric(matrix)) return transposed(symmetricEigen(matrix).columns.map(upright));
  const size = Math.max(...matrix.flat().map(abs));
  const found = [];
  const values = eigenvalues(matrix);
  values.forEach((value, k) => {
    const same = found.filter(({ value: other }) => other !== null && abs(sub(other, value)) <= 1e-6 * size).map(({ column }) => column);
    const shifted = inverse(matrix.map((row, i) => row.map((v, j) => i === j ? sub(v, add(value, size * 1.1e-8)) : v)));
    let v = matrix.map((_, i) => 1 + 0.37 * Math.sin(3 * i + 5 * k));
    for (let step = 0; step < 12; step++) {
      v = shifted.map((row) => row.reduce((sum, x, i) => add(sum, mul(x, v[i])), 0));
      for (const other of same) {
        const along = other.reduce((sum, x, i) => add(sum, mul(conj(x), v[i])), 0);
        v = v.map((x, i) => sub(x, mul(along, other[i])));
      }
      const length = Math.hypot(...v.map(abs));
      v = v.map((x) => div(x, length));
    }
    const rest = matrix.map((row, i) => sub(row.reduce((sum, x, j) => add(sum, mul(x, v[j])), 0), mul(value, v[i])));
    const isOne = Math.hypot(...rest.map(abs)) <= 1e-6 * size;
    found.push(isOne ? { value, column: upright(v) } : { value: null, column: Array(n).fill(NaN) });
  });
  return transposed(found.map(({ column }) => column));
}

/** The norm of a matrix: kind is 1 (columns), 2 (the longest that a column of length 1 gets), Infinity (rows), "F" or "*". */
export function norm(matrix, kind) {
  const sum = (v) => v.reduce((total, x) => total + abs(x), 0);
  if (kind === 1) return Math.max(...matrix[0].map((_, j) => sum(matrix.map((row) => row[j]))));
  if (kind === Infinity) return Math.max(...matrix.map(sum));
  if (kind === "F") return Math.hypot(...matrix.flat().map(abs));
  return kind === 2 ? singularValues(matrix)[0] : singularValues(matrix).reduce((a, b) => a + b, 0);
}
