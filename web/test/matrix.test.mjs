// Copyright (c) 2026 Dmytro Prytula
// SPDX-License-Identifier: MIT

import assert from "node:assert/strict";
import { test } from "node:test";
import { abs, mul, sub } from "../src/complex.js";
import * as N from "../src/learning.js";
import * as L from "../src/matrix.js";

const transposed = (a) => a[0].map((_, j) => a.map((row) => row[j]));
const near = (a, b, tolerance = 1e-9) => a.forEach((row, i) => row.forEach((v, j) => assert.ok(abs(sub(v, b[i][j])) <= tolerance * (1 + abs(b[i][j])), `${i},${j}: ${JSON.stringify(v)} is not ${JSON.stringify(b[i][j])}`)));
const close = (a, b, tolerance = 1e-9) => assert.ok(Math.abs(a - b) <= tolerance * (1 + Math.abs(b)), `${a} is not ${b}`);
const diagonal = (s) => s.map((v, i) => s.map((_, j) => i === j ? v : 0));
const random = (rows, columns, seed = 1) => N.randomNormal(rows, columns, seed);
const cases = [[[1, 2], [3, 4]], [[2, 0], [0, 2]], [[1, 1], [1, 1]], [[0, 0], [0, 0]], [[1, 2, 3]], [[1], [2]], random(3, 3), random(5, 3), random(3, 6), random(12, 12, 3)];

test("the factorizations give the matrix again", () => {
  for (const a of cases) {
    const { u, s, v } = L.svd(a);
    near(L.product(L.product(u, diagonal(s)), transposed(v)), a);
    for (const side of [u, v]) near(L.product(transposed(side), side), L.identity(s.length));
    assert.ok(s.every((x, i) => x >= 0 && (i === 0 || x <= s[i - 1])));
    const { q, r } = L.qr(a);
    near(L.product(q, r), a);
    near(L.product(transposed(q), q), L.identity(r.length));
    const p = L.pseudoinverse(a);
    near(L.product(L.product(a, p), a), a);
    near(L.product(L.product(p, a), p), p);
  }
  const a = random(4, 4, 2);
  const positive = L.product(a, transposed(a));
  near(L.product(L.cholesky(positive), transposed(L.cholesky(positive))), positive);
  assert.ok(Number.isNaN(L.cholesky([[1, 2], [2, 1]])[0][0]));
  assert.equal(L.rank(L.lowRank(random(6, 5), 2)), 2);
  close(L.condition([[2, 0], [0, 0.5]]), 4);
  assert.equal(L.condition([[1, 1], [1, 1]]), Infinity);
});

test("roots, logarithms and powers of matrices", () => {
  const a = random(3, 3, 5);
  for (const m of [[[4, 1], [1, 3]], [[1, 2], [0, 3]], [[0, -1], [1, 0]], L.product(a, transposed(a)), L.exp(a)]) {
    near(L.product(L.root(m), L.root(m)), m, 1e-7);
    near(L.exp(L.logarithm(m)), m, 1e-7);
    near(L.product(L.anyPower(m, 0.3), L.anyPower(m, 0.7)), m, 1e-7);
    near(L.product(L.product(L.anyPower(m, -0.5), m), L.anyPower(m, -0.5)), L.identity(m.length), 1e-7);
  }
  near(L.root([[1, 1], [1, 1]]), [[Math.SQRT1_2, Math.SQRT1_2], [Math.SQRT1_2, Math.SQRT1_2]]);
  assert.ok(Number.isNaN(L.root([[0, 1], [0, 0]])[0][0]));
  assert.ok(Number.isNaN(L.logarithm([[0, 0], [0, 1]])[0][0]));
});

test("eigenvectors", () => {
  for (const a of [[[2, 1], [1, 2]], [[1, 2], [3, 4]], [[0, -1], [1, 0]], [[2, 0, 0], [0, 2, 0], [0, 0, 5]], [[2, 1, 0], [0, 3, 0], [0, 0, 2]], random(4, 4, 7), random(6, 6, 8)]) {
    const [values, vectors] = [L.eigenvalues(a), L.eigenvectors(a)];
    near(L.product(a, vectors), vectors.map((row) => row.map((v, j) => mul(v, values[j]))), 1e-6);
    transposed(vectors).forEach((v) => close(Math.hypot(...v.map(abs)), 1));
    assert.ok(abs(L.determinant(vectors)) > 1e-6);
  }
  const defective = L.eigenvectors([[1, 1], [0, 1]]);  // only one direction
  assert.deepEqual(transposed(defective).map((v) => Number.isNaN(v[0])), [false, true]);
});

test("activations", () => {
  assert.deepEqual([N.relu(-2), N.relu(3), N.sigmoid(0), N.sigmoid(800), N.sigmoid(-800)], [0, 3, 0.5, 1, 0]);
  close(N.gelu(1), 0.8413447460685429, 1e-7);
  close(N.silu(1), 0.7310585786300049);
  close(N.softplus(0), Math.log(2));
  close(N.softplus(-800), 0);
  close(N.logsumexp([1000, 1000]), 1000 + Math.log(2));
  const p = N.softmax([1, 2, 3]);
  [0.09003057317038046, 0.24472847105479764, 0.6652409557748218].forEach((v, i) => close(p[i], v));
  assert.deepEqual(N.softmax([1000, 0]), [1, 0]);
});

test("gradients", () => {
  const rosenbrock = ([x, y]) => (1 - x) ** 2 + 100 * (y - x * x) ** 2;
  assert.deepEqual(N.gradient(rosenbrock, [1, 1]), [0, 0]);
  const g = N.gradient(rosenbrock, [-1, 2]);
  close(g[0], 396);
  close(g[1], 200);
  near(N.hessian(rosenbrock, [1, 1]), [[802, -400], [-400, 200]], 1e-6);
  assert.deepEqual(N.hessian(([x, y]) => x * x - y * y, [3, 4]), [[2, 0], [0, -2]]);
  near(N.jacobian(([r, a]) => [r * Math.cos(a), r * Math.sin(a)], [2, 1]), [[Math.cos(1), -2 * Math.sin(1)], [Math.sin(1), 2 * Math.cos(1)]]);
});

test("optimizers find the minimum", () => {
  const f = ([x, y]) => (x - 1) ** 2 + 10 * (y + 2) ** 2;
  for (const path of [N.descent(f, [5, 5], 0.05, 300), N.momentum(f, [5, 5], 0.02, 0.8, 300), N.adam(f, [5, 5], 0.3, 600)]) {
    assert.deepEqual(path[0], [5, 5]);
    near([path.at(-1)], [[1, -2]], 1e-3);
  }
  const first = N.adam(f, [5, 5], 0.1, 1)[1];  // the first step is as long as the rate, whatever the gradient
  close(first[0], 4.9, 1e-6);
  close(first[1], 4.9, 1e-6);
  assert.ok(N.descent(f, [5, 5], 1, 1000).length < 100);  // flies away
});

test("probabilities", () => {
  const sample = random(50, 50, 4).flat();
  const mean = sample.reduce((a, b) => a + b) / sample.length;
  assert.ok(Math.abs(mean) < 0.06);
  assert.ok(Math.abs(sample.reduce((a, b) => a + (b - mean) ** 2, 0) / sample.length - 1) < 0.08);
  assert.deepEqual(random(2, 2, 4), random(2, 2, 4));
  assert.notDeepEqual(random(2, 2, 4), random(2, 2, 5));
  close(N.gauss(0, 0, 1), 0.3989422804014327);
  close(N.gaussOf([1, 2], [0, 0], [[1, 0], [0, 4]]), N.gauss(1, 0, 1) * N.gauss(2, 0, 4));
  close(N.entropy([0.5, 0.5]), Math.log(2));
  assert.equal(N.entropy([1, 0]), 0);
  close(N.divergence([0.5, 0.5], [0.9, 0.1]), 0.5108256237659907);
  assert.equal(N.divergence([0.3, 0.7], [0.3, 0.7]), 0);
  assert.equal(N.divergence([0.5, 0.5], [1, 0]), Infinity);
  assert.ok(Number.isNaN(N.entropy([-1, 2])));
});

test("convolutions", () => {
  assert.deepEqual(N.convolution([[1, 2, 3, 4]], [[1, -1]], 1, 0), [[-1, -1, -1]]);
  assert.deepEqual(N.convolution([[1, 2, 3, 4]], [[1, 1, 1]], 1, 1), [[3, 6, 9, 7]]);
  assert.deepEqual(N.convolution([[1], [2], [3], [4]], [[1], [0]], 2, 0), [[1], [3]]);
  assert.deepEqual(N.convolution([[1, 2, 3], [4, 5, 6], [7, 8, 9]], [[1, 0], [0, 1]], 1, 0), [[6, 8], [12, 14]]);
});
