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
