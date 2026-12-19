// Copyright (c) 2026 Dmytro Prytula
// SPDX-License-Identifier: MIT

// What the rows of a scene mean: values, sliders, and things to draw. Rows may use names defined in any other row.
//
// Formulas are compiled to JavaScript. Lists, points and matrices exist only while compiling: [1, 2] + x becomes two
// formulas. With complex numbers switched on, every operation is a call of complex.js instead of a JavaScript operator.
import * as complex from "./complex.js";
import * as learning from "./learning.js";
import { FUNCTIONS, MathError, functionHeader, parse, tokenize } from "./latex.js";
import * as runtime from "./functions.js";
import * as matrices from "./matrix.js";

const MAX_LIST = 10_000;
const MAX_PLOTS = 500;

// A compiled value: {kind: "num"|"bool", js, free}, {kind: "point"|"list", items} or {kind: "matrix", items, rows, columns}
// with the items row by row. free holds the JavaScript names of
// the variables in js that have no value yet.
const num = (js, free = new Set()) => ({ kind: "num", js, free });
const literal = (v) => v instanceof complex.Complex ? num(`C.make(${v.re}, ${v.im})`) : num(Number.isNaN(v) ? "NaN" : v < 0 || Object.is(v, -0) ? `(${v})` : String(v));
const point = (items) => ({ kind: "point", items });
/** A straight line between two places: the coordinates of one end, and then those of the other. */
const segment = (items) => ({ kind: "segment", items });
const list = (items) => {
  if (items.length > MAX_LIST) throw new MathError("The list is too long");
  return { kind: "list", items };
};
const matrix = (rows, columns, items) => {
  if (items.length > 2_500) throw new MathError("The matrix is too big");
  return rows === 1 && columns === 1 ? items[0] : { kind: "matrix", items, rows, columns };
};
const union = (values) => new Set(values.flatMap((value) => [...freeOf(value)]));
const freeOf = (value) => value.items ? union(value.items) : value.free;
const mapLeaves = (value, f) => value.items ? { ...value, items: value.items.map((item) => mapLeaves(item, f)) } : f(value);

/** Makes a function of the named variables out of a compiled number or condition. */
export function toFunction(value, ...names) {
  return new Function("M", "C", "L", "N", `return (${names.join(", ")}) => ${value.js};`)(runtime, complex, matrices, learning);
}
const evaluate = (value) => toFunction(value)();

const ANGLE_IN = new Set(["sin", "cos", "tan", "cot", "sec", "csc"]);
const ANGLE_OUT = new Set(["arcsin", "arccos", "arctan", "arccot", "arcsec", "arccsc"]);
const SIMPLE = {
  sin: (a) => `Math.sin(${a})`, cos: (a) => `Math.cos(${a})`, tan: (a) => `Math.tan(${a})`,
  cot: (a) => `(1 / Math.tan(${a}))`, sec: (a) => `(1 / Math.cos(${a}))`, csc: (a) => `(1 / Math.sin(${a}))`,
  arcsin: (a) => `Math.asin(${a})`, arccos: (a) => `Math.acos(${a})`, arctan: (a) => `Math.atan(${a})`,
  arccot: (a) => `(Math.PI / 2 - Math.atan(${a}))`, arcsec: (a) => `Math.acos(1 / ${a})`, arccsc: (a) => `Math.asin(1 / ${a})`,
  sinh: (a) => `Math.sinh(${a})`, cosh: (a) => `Math.cosh(${a})`, tanh: (a) => `Math.tanh(${a})`,
  coth: (a) => `(1 / Math.tanh(${a}))`, sech: (a) => `(1 / Math.cosh(${a}))`, csch: (a) => `(1 / Math.sinh(${a}))`,
  arsinh: (a) => `Math.asinh(${a})`, arcosh: (a) => `Math.acosh(${a})`, artanh: (a) => `Math.atanh(${a})`,
  ln: (a) => `Math.log(${a})`, exp: (a) => `Math.exp(${a})`, sign: (a) => `Math.sign(${a})`, sqrt: (a) => `Math.sqrt(${a})`,
  floor: (a) => `Math.floor(${a})`, ceil: (a) => `Math.ceil(${a})`, gamma: (a) => `M.gamma(${a})`, erf: (a) => `M.erf(${a})`,
  log2: (a) => `Math.log2(${a})`,
};
const BINARY = { mod: "M.mod", gcd: "M.gcd", lcm: "M.lcm", nCr: "M.nCr", nPr: "M.nPr" };
/** Functions that also take complex numbers: what is called in complex.js. */
const COMPLEX = {
  ...Object.fromEntries(["sin", "cos", "tan", "arcsin", "arccos", "arctan", "sinh", "cosh", "tanh", "arsinh", "arcosh", "artanh", "ln", "exp", "sqrt"]
    .map((f) => [f, (a) => `C.${f}(${a})`])),
  cot: (a) => `C.div(1, C.tan(${a}))`, sec: (a) => `C.div(1, C.cos(${a}))`, csc: (a) => `C.div(1, C.sin(${a}))`,
  coth: (a) => `C.div(1, C.tanh(${a}))`, sech: (a) => `C.div(1, C.cosh(${a}))`, csch: (a) => `C.div(1, C.sinh(${a}))`,
  arccot: (a) => `C.sub(Math.PI / 2, C.arctan(${a}))`, arcsec: (a) => `C.arccos(C.div(1, ${a}))`, arccsc: (a) => `C.arcsin(C.div(1, ${a}))`,
  log2: (a) => `C.log(${a}, 2)`,
};
const OPERATORS = { "+": "add", "-": "sub", "*": "mul", "/": "div" };
const AGGREGATES = { min: "Math.min", max: "Math.max", mean: "M.mean", median: "M.median", total: "M.total", stdev: "M.stdev", var: "M.variance" };

const MATRIX_FUNCTIONS = new Set(["det", "inv", "transpose", "trace", "rank", "rref", "eigenvalues", "identity", "dot", "cross", "norm"]);

/** Work on each entry of a matrix, unlike e^A or the root of one. */
const ACTIVATIONS = new Set(["relu", "sigmoid", "gelu", "silu", "softplus"]);
const FACTORIZATIONS = new Set(["svd", "singularvalues", "eigenvectors", "qr", "cholesky", "lowrank", "pinv", "cond"]);
const WITH_FUNCTION = new Set(["grad", "hessian", "jacobian", "iterate", "descent", "momentum", "adam"]);
const MAX_STEPS = 5_000;

const matrixCode = ({ rows, columns, items }) =>
  `[${Array.from({ length: rows }, (_, i) => `[${items.slice(i * columns, (i + 1) * columns).map((item) => item.js).join(", ")}]`).join(", ")}]`;
const transpose = ({ rows, columns, items }) =>
  ({ kind: "matrix", rows: columns, columns: rows, items: Array.from({ length: items.length }, (_, k) => items[(k % rows) * columns + Math.floor(k / rows)]) });

class Compiler {
  /**
   * @param free       variables that may stay without a value: name -> compiled value
   * @param definitions name -> {node, params?} of the rows that define something
   */
  constructor(free, definitions, { degrees = false, complex: withComplex = false }) {
    this.free = free;
    this.definitions = definitions;
    this.degrees = degrees;
    this.complex = withComplex;
    this.done = new Map();
    this.inProgress = new Set();
    this.names = 0;
    this.undefined = new Set();
    /** What stands for the variables of the derivatives around the place being compiled: name -> compiled value. */
    this.varied = new Map();
    /** y = ... and z = ..., for dy/dx: name -> node; set by analyze(). */
    this.dependent = new Map();
    /** Finds a name that a regression gives a value to; set by analyze(). */
    this.fitted = () => null;
  }

  variable(n) {
    if (this.varied.size && this.dependsOnVaried(n)) return this.compile(this.definitions.get(n).node, new Map());
    if (this.done.has(n)) return this.done.get(n);
    const definition = this.definitions.get(n);
    if (!definition || definition.params) return null;
    if (this.inProgress.has(n)) throw new MathError(`${n} is defined by itself`);
    this.inProgress.add(n);
    try {
      let value = this.compile(definition.node, new Map());
      value = mapLeaves(value, (leaf) => leaf.kind === "num" && leaf.free.size === 0 ? literal(evaluate(leaf)) : leaf);
      this.done.set(n, value);
      return value;
    }
    finally {
      this.inProgress.delete(n);
    }
  }

  /** Whether a name is defined, maybe through other names, with a variable that a derivative is taken by. */
  dependsOnVaried(n, seen = new Set()) {
    const definition = this.definitions.get(n);
    if (!definition || seen.has(n)) return false;
    seen.add(n);
    let found = false;
    walk(definition.node, (part) => {
      const used = part.t === "id" || part.t === "fn" ? part.n : part.t === "part" ? part.of : part.t === "call" || part.t === "prime" ? part.f : null;
      if (used === null || definition.params?.includes(used) || found) return;
      found = this.varied.has(used) || this.dependsOnVaried(used, seen);
    });
    return found;
  }

  lookup(n, scope) {
    const value = scope.get(n) ?? this.varied.get(n) ?? this.variable(n) ?? this.free.get(n) ?? this.fitted(n);
    if (value) return value;
    if (n === "pi") return num("Math.PI");
    if (n === "e") return num("Math.E");
    if (n === "i" && this.complex) return num("C.make(0, 1)");
    if (this.definitions.get(n)?.params) throw new MathError(`${n} is a function, write ${n}(...)`);
    this.undefined.add(n);
    return literal(NaN);
  }

  /** Applies f to numbers, or item by item to lists and points. */
  each(values, f) {
    const lists = values.filter((value) => value.kind === "list");
    if (lists.length === 0) return f(...values);
    const length = Math.min(...lists.map((value) => value.items.length));
    return list(Array.from({ length }, (_, i) => this.each(values.map((value) => value.kind === "list" ? value.items[i] : value), f)));
  }

  /** The code of an operation on two numbers. */
  operation(x, sign, y) {
    return this.complex ? `C.${OPERATORS[sign]}(${x}, ${y})` : `(${x} ${sign} ${y})`;
  }

  /** The code for a number where a complex one makes no sense. */
  real(js) {
    return this.complex ? `C.real(${js})` : js;
  }

  /** A value for drawing: without complex numbers. */
  forPlot(value) {
    return this.complex ? mapLeaves(value, (leaf) => leaf.kind === "num" ? { ...leaf, js: `C.real(${leaf.js})` } : leaf) : value;
  }

  numbers(values, f) {
    return this.each(values, (...items) => {
      for (const item of items) {
        if (item.kind !== "num") throw new MathError(`This needs numbers, not ${{ point: "points", matrix: "a matrix", segment: "a segment", path: "a path", heatmap: "a heatmap" }[item.kind] ?? "conditions"}`);
      }
      return num(f(...items.map((item) => item.js)), union(items));
    });
  }

  constant(value, what) {
    if (value.kind !== "num") throw new MathError(`${what} must be a number`);
    if (freeOf(value).size) throw new MathError(`${what} cannot depend on a variable`);
    return complex.real(evaluate(value));
  }

  /** The matrix that the code js makes. Without variables it is calculated right away: long products stay short. */
  matrixOf(js, rows, columns, free) {
    const items = free.size === 0
      ? evaluate({ js }).flat().map(literal)
      : Array.from({ length: rows * columns }, (_, k) => num(`${js}[${Math.floor(k / columns)}][${k % columns}]`, free));
    return matrix(rows, columns, items);
  }

  matrixCall(f, { rows, columns, items }, ...rest) {
    return this.matrixOf(`L.${f}(${[matrixCode({ rows, columns, items }), ...rest].join(", ")})`, rows, columns, union(items));
  }

  matrixProduct(a, b) {
    if (a.columns !== b.rows) throw new MathError(`A ${a.rows}×${a.columns} matrix cannot be multiplied by a ${b.rows}×${b.columns} one`);
    return this.matrixOf(`L.product(${matrixCode(a)}, ${matrixCode(b)})`, a.rows, b.columns, new Set([...freeOf(a), ...freeOf(b)]));
  }

  /** Calculates with each entry of a matrix on its own: the first value is a function, or a matrix of functions. */
  entries(values, f) {
    return this.each(values, (first, ...rest) => first.kind === "matrix"
      ? matrix(first.rows, first.columns, first.items.map((item) => this.numbers([item, ...rest], f))) : this.numbers([first, ...rest], f));
  }

  /** base^a for a matrix; base is null for e. */
  exponential(a, base = null) {
    if (a.rows !== a.columns) throw new MathError("Only a square matrix can be an exponent");
    return this.matrixCall("exp", base ? this.multiply(a, this.numbers([base], (x) => this.complex ? `C.ln(${x})` : `Math.log(${x})`)) : a);
  }

  add(a, b, sign) {
    return this.each([a, b], (m, n) => {
      if (m.kind === "point" && n.kind === "point" && m.items.length === n.items.length) return point(m.items.map((item, i) => this.add(item, n.items[i], sign)));
      if (m.kind === "point" || n.kind === "point") throw new MathError("A point can only be added to a point");
      if (m.kind === "matrix" || n.kind === "matrix") {
        if (m.rows !== n.rows || m.columns !== n.columns) throw new MathError("A matrix can only be added to a matrix of the same size");
        return matrix(m.rows, m.columns, m.items.map((item, i) => this.add(item, n.items[i], sign)));
      }
      return this.numbers([m, n], (x, y) => this.operation(x, sign, y));
    });
  }

  multiply(a, b) {
    return this.each([a, b], (m, n) => {
      if (m.kind === "matrix" && n.kind === "matrix") return this.matrixProduct(m, n);
      if (m.kind === "matrix" && n.kind === "point") {  // the point as a column; a point again if it can be one
        const result = this.matrixProduct(m, { rows: n.items.length, columns: 1, items: n.items });
        return m.rows === 2 || m.rows === 3 ? point(result.items) : result;
      }
      if (m.kind === "point" && n.kind === "matrix") throw new MathError("Write the matrix before the point");
      if (m.kind === "matrix") return { ...m, items: m.items.map((item) => this.multiply(item, n)) };
      if (n.kind === "matrix") return { ...n, items: n.items.map((item) => this.multiply(m, item)) };
      if (m.kind === "point" && n.kind === "point") {
        if (m.items.length !== n.items.length) throw new MathError("The points have different dimensions");
        return m.items.map((item, i) => this.multiply(item, n.items[i])).reduce((x, y) => this.add(x, y, "+"));
      }
      if (m.kind === "point") return point(m.items.map((item) => this.multiply(item, n)));
      if (n.kind === "point") return point(n.items.map((item) => this.multiply(m, item)));
      return this.numbers([m, n], (x, y) => this.operation(x, "*", y));
    });
  }

  power(node, scope) {
    const base = this.compile(node.a, scope);
    const exponent = node.b;
    if (base.kind === "matrix") {
      if (exponent.t === "id" && exponent.n === "T" && !scope.has("T") && !this.definitions.has("T")) return transpose(base);
      if (base.rows !== base.columns) throw new MathError(exponent.t === "id" && exponent.n === "T" ? "T has a value here, so this is a power; for the other meaning write transpose(...)" : "Only a square matrix has powers");
      const power = this.compile(exponent, scope);
      if (power.kind === "num" && freeOf(power).size) return this.matrixOf(`L.anyPower(${matrixCode(base)}, ${this.real(power.js)})`, base.rows, base.columns, union([...base.items, power]));
      const n = this.constant(power, "The power of a matrix");
      return this.matrixCall("anyPower", base, String(n));
    }
    const sign = exponent.t === "neg" ? -1 : 1;
    const fraction = sign < 0 ? exponent.a : exponent;
    if (!this.complex && fraction.t === "div" && Number.isInteger(fraction.a.v) && Number.isInteger(fraction.b.v)) {
      return this.numbers([base], (x) => `M.ratPow(${x}, ${sign * fraction.a.v}, ${fraction.b.v})`);
    }
    const power = this.compile(exponent, scope);
    const isE = node.a.t === "id" && node.a.n === "e" && base.js === "Math.E";
    if (power.kind === "matrix" || power.kind === "list" && power.items.some((item) => item.kind === "matrix")) {
      return this.each([base, power], (x, a) => {
        if (a.kind !== "matrix") throw new MathError("The exponents must be either numbers or matrices");
        return this.exponential(a, isE ? null : x);
      });
    }
    if (isE) return this.numbers([power], (x) => this.complex ? `C.exp(${x})` : `Math.exp(${x})`);
    if (exponent.t === "num" && exponent.v === 2 && base.kind === "point") return this.multiply(base, base);
    return this.numbers([base, power], (x, y) => this.complex ? `C.pow(${x}, ${y})` : `Math.pow(${x}, ${y})`);
  }

  compare(node, scope) {
    const items = node.items.map((item) => this.compile(item, scope));
    return this.each(items, (...values) => {
      if (values.some((value) => value.kind !== "num")) throw new MathError("Only numbers can be compared");
      const sides = values.map((value) => this.real(value.js));
      const parts = node.ops.map((op, i) => op === "=" ? `M.eq(${sides[i]}, ${sides[i + 1]})` : `${sides[i]} ${op} ${sides[i + 1]}`);
      return { kind: "bool", js: `(${parts.join(" && ")})`, free: union(values) };
    });
  }

  cases(node, scope) {
    const branches = node.branches.map(([condition, value]) =>
      [condition && this.compile(condition, scope), value ? this.compile(value, scope) : literal(1)]);
    const choose = (condition, yes, no) => this.each([condition, yes, no], (c, a, b) => {
      if (c.kind !== "bool") throw new MathError("Write a condition before the colon");
      if (a.kind === "matrix" || b.kind === "matrix") throw new MathError("A matrix cannot have conditions");
      if (a.kind === "point" || b.kind === "point") {
        const size = (a.items ?? b.items).length;
        const item = (value, i) => value.kind === "point" ? value.items[i] : value;
        return point(Array.from({ length: size }, (_, i) => choose(c, item(a, i), item(b, i))));
      }
      return num(`(${c.js} ? ${a.js} : ${b.js})`, union([c, a, b]));
    });
    let result = literal(NaN);
    for (const [condition, value] of branches.reverse()) result = condition ? choose(condition, value, result) : value;
    return result;
  }

  /** Compiles a with v as the parameter of a JavaScript function; returns the function's code for each result. */
  lambda(v, a, scope, varies = false) {
    const js = `$${++this.names}`;
    const inner = new Map(scope).set(v, num(js, new Set([js])));
    const outer = this.varied;
    if (varies) this.varied = new Map(outer).set(v, inner.get(v));
    let body;
    try {
      body = this.compile(a, inner);
    }
    finally {
      this.varied = outer;
    }
    return mapLeaves(body, (leaf) => {
      if (leaf.kind !== "num") throw new MathError("This needs a number, not a condition");
      const free = new Set(leaf.free);
      free.delete(js);
      return num(`((${js}) => ${leaf.js})`, free);
    });
  }

  callUser(f, args, scope) {
    const { params, node } = this.definitions.get(f);
    if (params.length !== args.length) throw new MathError(`${f} needs ${params.length} value${params.length > 1 ? "s" : ""} in the brackets`);
    const key = `${f}()`;
    if (this.inProgress.has(key)) throw new MathError(`${f} is defined by itself`);
    this.inProgress.add(key);
    try {
      return this.each(args, (...values) => {
        const inner = new Map();
        const bound = [];  // arguments that are worth a JavaScript variable
        params.forEach((param, i) => {
          const value = values[i];
          if (value.kind === "num" && !/^[\w.$]+$/.test(value.js)) {
            const js = `$${++this.names}`;
            bound.push([js, value]);
            inner.set(param, num(js, new Set([js])));
          }
          else inner.set(param, value);
        });
        const body = this.compile(node, inner);
        if (bound.length === 0) return body;
        return mapLeaves(body, (leaf) => {
          const used = bound.filter(([js]) => leaf.free.has(js));
          if (used.length === 0) return leaf;
          const free = new Set([...leaf.free, ...union(used.map(([, value]) => value))]);
          for (const [js] of used) free.delete(js);
          return { ...leaf, js: `((${used.map(([js]) => js).join(", ")}) => ${leaf.js})(${used.map(([, value]) => value.js).join(", ")})`, free };
        });
      });
    }
    finally {
      this.inProgress.delete(key);
    }
  }

  // ---- deep learning ---------------------------------------------------------------------------------

  /** The numbers of the array that the code js makes; calculated right away if they do not depend on a variable. */
  arrayOf(js, count, free) {
    if (free.size === 0) return evaluate({ js }).map(literal);
    return Array.from({ length: count }, (_, i) => num(`${js}[${i}]`, free));
  }

  arrayCode(items) {
    for (const item of items) if (item.kind !== "num") throw new MathError("This needs numbers");
    return `[${items.map((item) => this.real(item.js)).join(", ")}]`;
  }

  column(items) { return matrix(items.length, 1, items); }

  /** A matrix of numbers without variables, as an array of rows. */
  fixed(value, f) {
    const { rows, columns, items } = value.kind === "num" ? { rows: 1, columns: 1, items: [value] } : value;
    if (value.kind !== "num" && value.kind !== "matrix") throw new MathError(`${f} needs a matrix`);
    if (freeOf(value).size) throw new MathError(`${f} cannot depend on a variable; a slider is fine`);
    const numbers = items.map(evaluate);
    return Array.from({ length: rows }, (_, i) => numbers.slice(i * columns, (i + 1) * columns));
  }

  /** The compiled value of rows of numbers. */
  given(rows) { return matrix(rows.length, rows[0].length, rows.flat().map(literal)); }

  factorize(f, args) {
    const [a, k] = args;
    if (args.length !== (f === "lowrank" ? 2 : 1)) throw new MathError(f === "lowrank" ? "lowrank needs a matrix and a rank" : `${f} needs one matrix`);
    const isMany = a.kind === "list" && a.items.some((item) => item.kind === "matrix");
    if (isMany) return list(a.items.map((item) => this.factorize(f, [item, ...args.slice(1)])));
    if (a.kind === "matrix" && a.rows !== a.columns && (f === "eigenvectors" || f === "cholesky")) throw new MathError(`${f} needs a square matrix`);
    if (a.kind === "matrix" && f === "pinv") return this.matrixOf(`L.pseudoinverse(${matrixCode(a)})`, a.columns, a.rows, freeOf(a));
    if (a.kind === "matrix" && f === "cond") return num(`L.condition(${matrixCode(a)})`, freeOf(a));
    const rows = this.fixed(a, f);
    if (f === "svd") {
      const { u, s, v } = matrices.svd(rows);
      return list([u, s.map((x, i) => s.map((_, j) => i === j ? x : 0)), v].map((part) => this.given(part)));
    }
    if (f === "qr") {
      const { q, r } = matrices.qr(rows);
      return list([q, r].map((part) => this.given(part)));
    }
    if (f === "singularvalues") return list(matrices.singularValues(rows).map(literal));
    if (f === "cholesky") return this.given(matrices.cholesky(rows));
    if (f === "lowrank") return this.given(matrices.lowRank(rows, this.constant(k, "The rank")));
    if (f === "pinv") return this.given(matrices.pseudoinverse(rows));
    if (f === "cond") return literal(matrices.condition(rows));
    const vectors = matrices.eigenvectors(rows);
    if (!this.complex && vectors.flat().some((v) => v instanceof complex.Complex)) throw new MathError("Some eigenvectors are complex: switch on complex numbers in the settings ⚙");
    return this.given(vectors);
  }

  /** The numbers that belong together: a list, a matrix with one row or column, or each row of another matrix. */
  groups(value, f) {
    if (value.kind === "list") return [value.items];
    if (value.kind !== "matrix") throw new MathError(`${f} needs a list or a matrix`);
    const { rows, columns, items } = value;
    return rows === 1 || columns === 1 ? [items] : Array.from({ length: rows }, (_, i) => items.slice(i * columns, (i + 1) * columns));
  }

  /** One number for each group of numbers. */
  reduceGroups(f, args, code) {
    const groups = args.map((arg) => this.groups(arg, f));
    if (groups.some((group) => group.length !== groups[0].length || group[0].length !== groups[0][0].length)) throw new MathError(`${f} needs values of the same size`);
    const results = groups[0].map((_, i) => num(`${code}(${groups.map((group) => this.arrayCode(group[i])).join(", ")})`, union(groups.flatMap((group) => group[i]))));
    return results.length === 1 ? results[0] : this.column(results);
  }

  softmax(value, temperature) {
    const t = temperature ? [temperature] : [];
    for (const item of t) if (item.kind !== "num") throw new MathError("The temperature is a number");
    const items = this.groups(value, "softmax").flatMap((group) =>
      this.arrayOf(`N.softmax(${[this.arrayCode(group), ...t.map((item) => this.real(item.js))].join(", ")})`, group.length, union([...group, ...t])));
    return { ...value, items };
  }

  /** A function of another row, of the numbers of a place: {js, value, free}, where js is the name of the array of them. */
  functionOf(node, place, f) {
    if (node?.t !== "fn") throw new MathError(`${f} needs a function from another row first: f(x,y)=... and then ${f}(f, ...)`);
    const { params } = this.definitions.get(node.n);
    const size = place.kind === "num" ? 1 : place.items.length;
    if (params.length !== 1 && params.length !== size) throw new MathError(`${node.n} needs ${params.length} values, and the place has ${size}`);
    const js = `$${++this.names}`;
    const items = Array.from({ length: size }, (_, i) => num(`${js}[${i}]`, new Set([js])));
    const value = this.callUser(node.n, params.length === size ? items : [{ kind: "matrix", rows: size, columns: 1, items }]);
    if (value.kind !== "num" && value.kind !== "matrix") throw new MathError(`${node.n} must give a number or a matrix here`);
    const free = freeOf(value);
    free.delete(js);
    return { js, value, free, name: node.n };
  }

  callWithFunction(f, nodes, scope) {
    const [node, ...rest] = nodes;
    const names = { grad: "grad(f, p)", hessian: "hessian(f, p)", jacobian: "jacobian(F, p)", iterate: "iterate(F, p, steps)", descent: "descent(f, p, rate, steps)",
      momentum: "momentum(f, p, rate, 0.9, steps)", adam: "adam(f, p, rate, steps)" };
    const count = names[f].split(",").length;
    if (nodes.length !== count) throw new MathError(`Write ${names[f]}`);
    const [place, ...numbers] = rest.map((arg) => this.compile(arg, scope));
    if (place.kind === "list") return list(place.items.map((item) => this.applyFunction(f, node, item, numbers)));
    return this.applyFunction(f, node, place, numbers);
  }

  applyFunction(f, node, given, numbers) {
    const place = given.kind === "point" ? this.column(given.items) : given;
    if (place.kind !== "num" && !(place.kind === "matrix" && place.columns === 1)) throw new MathError(`The place in ${f} is a matrix with one column`);
    const { js, value, free, name } = this.functionOf(node, place, f);
    const items = place.kind === "num" ? [place] : place.items;
    const size = items.length;
    const isSingle = f !== "jacobian" && f !== "iterate";
    if (isSingle && value.kind !== "num") throw new MathError(`${name} must give a number here`);
    const all = new Set([...free, ...freeOf(place)]);
    const code = `((${js}) => ${isSingle ? this.real(value.js) : this.arrayCode(value.items ?? [value])})`;
    const at = this.arrayCode(items);
    if (f === "grad") return this.column(this.arrayOf(`N.gradient(${code}, ${at})`, size, all));
    if (f === "hessian") return this.matrixOf(`N.hessian(${code}, ${at})`, size, size, all);
    if (f === "jacobian") return this.matrixOf(`N.jacobian(${code}, ${at})`, value.items?.length ?? 1, size, all);

    if (all.size) throw new MathError(`${f} cannot depend on a variable; a slider is fine`);
    const steps = this.constant(numbers.at(-1), "The number of steps");
    if (!Number.isInteger(steps) || steps < 0 || steps > MAX_STEPS) throw new MathError(`The number of steps is a whole number up to ${MAX_STEPS}`);
    const others = numbers.slice(0, -1).map((item) => this.constant(item, "The rate"));
    if (f === "iterate" && (value.items?.length ?? 1) !== size) throw new MathError(`${name} must give as many numbers as it takes: ${size}`);
    const call = evaluate({ js: code });
    const states = learning[f](call, evaluate({ js: at }), ...others, steps);
    return { ...list(states.map((state) => this.column(state.map(literal)))), isPath: true };
  }

  /** The line through the places in a list; with a function of two numbers it lies on its surface. */
  path(nodes, scope) {
    const [first, node] = nodes;
    const value = first && first.t !== "fn" ? this.compile(first, scope) : null;
    if (!value || nodes.length > 2 || node && node.t !== "fn") throw new MathError("Write path(P), or path(P, f) for a path on the surface z = f(x,y)");
    const places = value.kind === "list" ? value.items : [];
    if (!places.length || !places.every((item) => item.kind === "matrix" && item.columns === 1 && item.rows >= 2)) throw new MathError("path needs a list of matrices with one column");
    if (freeOf(value).size) throw new MathError("path cannot depend on a variable; a slider is fine");
    const numbers = places.map((item) => item.items.map(evaluate));
    if (!node) return { kind: "path", items: numbers.flat().map(literal), size: places[0].rows, every: 1 };
    const { js, value: height, free } = this.functionOf(node, { kind: "matrix", items: [0, 0] }, "path");
    if (height.kind !== "num" || free.size) throw new MathError(`${node.n} must give a number here`);
    const f = evaluate({ js: `((${js}) => ${this.real(height.js)})` });
    const every = numbers.length > 500 ? 1 : 8;  // so that it follows the surface between two places
    const points = numbers.flatMap(([x, y], i) => i === 0 ? [[x, y]] : Array.from({ length: every }, (_, k) => {
      const [a, b] = numbers[i - 1];
      return [a + (x - a) * (k + 1) / every, b + (y - b) * (k + 1) / every];
    }));
    return { kind: "path", items: points.flatMap((p) => [...p, f(p)]).map(literal), size: 3, every };
  }

  gauss(args) {
    if (args.length < 1 || args.length > 3) throw new MathError("Write gauss(x, mean, variance), or with matrices gauss(x, mean, covariance)");
    const [x, mean = literal(0), variance = literal(1)] = args;
    if (x.kind !== "matrix") return this.numbers([x, mean, variance], (...js) => `N.gauss(${js.map((v) => this.real(v)).join(", ")})`);
    const n = x.rows;
    const isFitting = x.columns === 1 && (mean.kind === "num" || mean.rows === n && mean.columns === 1) && (variance.kind === "num" || variance.rows === n && variance.columns === n);
    if (!isFitting) throw new MathError(`gauss needs matrices that fit: ${n}×1, ${n}×1 and ${n}×${n}`);
    const middle = mean.kind === "num" ? Array(n).fill(mean) : mean.items;
    const spread = variance.kind === "num" ? Array.from({ length: n * n }, (_, k) => k % (n + 1) === 0 ? variance : literal(0)) : variance.items;
    const rows = Array.from({ length: n }, (_, i) => this.arrayCode(spread.slice(i * n, (i + 1) * n)));
    return num(`N.gaussOf(${this.arrayCode(x.items)}, ${this.arrayCode(middle)}, [${rows.join(", ")}])`, union([x, mean, variance]));
  }

  convolve(args) {
    const [a, kernel, stride = literal(1), padding = literal(0)] = args;
    const isPair = args.length >= 2 && args.length <= 4 && [a, kernel].every(({ kind }) => kind === "list" || kind === "matrix");
    if (!isPair) throw new MathError("Write conv(A, kernel), and if needed the stride and the padding: conv(A, kernel, 1, 0)");
    const [x, k] = [a, kernel].map((value) => value.kind === "matrix" ? value : { rows: 1, columns: value.items.length, items: value.items });
    const [step, rim] = [this.constant(stride, "The stride"), this.constant(padding, "The padding")];
    if (!Number.isInteger(step) || step < 1 || !Number.isInteger(rim) || rim < 0) throw new MathError("The stride is a whole number from 1 on, the padding one from 0 on");
    const size = (n, m) => learning.convolvedSize(n, m, step, n === 1 && m === 1 ? 0 : rim);
    const [rows, columns] = [size(x.rows, k.rows), size(x.columns, k.columns)];
    if (rows < 1 || columns < 1) throw new MathError("The kernel is larger than the matrix");
    const free = union([...x.items, ...k.items]);
    const result = this.matrixOf(`N.convolution(${matrixCode(x)}, ${matrixCode(k)}, ${step}, ${rim})`, rows, columns, free);
    return a.kind === "list" ? list(result.items ?? [result]) : result;
  }

  randomMatrix(args) {
    if (args.length < 2 || args.length > 3) throw new MathError("Write randn(rows, columns, seed)");
    const [rows, columns, seed = 1] = args.map((arg) => this.constant(arg, "Each value in randn"));
    if (![rows, columns].every((n) => Number.isInteger(n) && n >= 1) || rows * columns > 2500) throw new MathError("randn makes up to 2500 numbers");
    return this.given(learning.randomNormal(rows, columns, seed));
  }

  heatmap(args) {
    const [a, place] = args;
    if (place && !(place.kind === "matrix" && place.rows === 2 && place.columns === 1)) throw new MathError("Write heatmap(A), or heatmap(A, p) with a 2×1 matrix for its lower left corner");
    if (args.length < 1 || args.length > 2 || a.kind !== "matrix" && a.kind !== "list") throw new MathError("heatmap needs a matrix");
    if (args.some((arg) => freeOf(arg).size)) throw new MathError("heatmap cannot depend on a variable; a slider is fine");
    this.arrayCode(a.items);
    return { kind: "heatmap", rows: a.rows ?? 1, columns: a.columns ?? a.items.length, items: a.items, at: place ? place.items.map(evaluate).map(complex.real) : [0, 0] };
  }

  call(node, scope) {
    const f = node.f;
    if (WITH_FUNCTION.has(f)) return this.callWithFunction(f, node.args, scope);
    if (f === "path") return this.path(node.args, scope);
    const args = node.args.map((arg) => this.compile(arg, scope));
    if (FACTORIZATIONS.has(f)) return this.factorize(f, args);
    if (this.definitions.get(f)?.params) return this.callUser(f, args, scope);
    if (!FUNCTIONS.has(f) && !SIMPLE[f]) throw new MathError(`${f} is not a function`);

    if (MATRIX_FUNCTIONS.has(f)) return this.callMatrix(f, args);
    if (AGGREGATES[f]) {
      const items = args.length === 1 && args[0].kind === "list" ? args[0].items : args;
      if (items.length === 0) return literal(NaN);
      if (items.some((item) => item.kind === "list")) return this.each(args, (...row) => this.aggregate(f, row));
      return this.aggregate(f, items);
    }
    const needs = (n) => {
      if (args.length !== n) throw new MathError(`${f} needs ${n} value${n > 1 ? "s" : ""}`);
    };
    if (f === "segment" || f === "arrow") {
      needs(2);
      return this.each(args, (a, b) => ({ ...this.segment(a, b, f), isArrow: f === "arrow" }));
    }
    if (ACTIVATIONS.has(f)) {
      needs(1);
      return this.entries(args, (x) => `N.${f}(${this.real(x)})`);
    }
    if (f === "softmax") {
      if (args.length !== 1 && args.length !== 2) throw new MathError("Write softmax(z), or softmax(z, temperature)");
      return this.softmax(...args);
    }
    if (f === "logsumexp" || f === "entropy" || f === "crossentropy" || f === "kl") {
      needs(f === "logsumexp" || f === "entropy" ? 1 : 2);
      return this.reduceGroups(f, args, `N.${f === "kl" ? "divergence" : f}`);
    }
    if (f === "gauss") return this.gauss(args);
    if (f === "conv") return this.convolve(args);
    if (f === "randn") return this.randomMatrix(args);
    if (f === "heatmap") return this.heatmap(args);
    if ((f === "sqrt" || f === "ln") && args.length === 1 && args[0].kind === "matrix") {
      if (args[0].rows !== args[0].columns) throw new MathError(`Only a square matrix has ${f === "ln" ? "a logarithm" : "a root"}`);
      return this.matrixCall(f === "ln" ? "logarithm" : "root", args[0]);
    }
    if (f === "exp" && args.length === 1 && args[0].kind === "matrix") return this.exponential(args[0]);
    if (f === "len" || f === "sort") {
      needs(1);
      if (f === "len" && (args[0].kind === "segment" || args[0].kind === "matrix" && args[0].columns === 1)) return this.norm(args[0]);
      if (args[0].kind !== "list") throw new MathError(f === "len" ? "len needs a segment, a list, or a matrix with one column" : `${f} needs a list`);
      if (f === "len") return literal(args[0].items.length);
      return list(args[0].items.map((item) => this.constant(item, "A sorted list")).sort((a, b) => a - b).map(literal));
    }
    if (f === "abs") {
      needs(1);
      return this.each(args, (a) => a.kind === "matrix" && (a.rows === 1) === (a.columns === 1) ? this.callMatrix("det", [a]) : a.kind === "matrix" || a.kind === "segment" ? this.norm(a) : a.kind === "point" ? this.norm(a)
        : this.numbers([a], (x) => this.complex ? `C.abs(${x})` : `Math.abs(${x})`));
    }
    if (f === "real" || f === "imag" || f === "arg" || f === "conj") {
      needs(1);
      const code = this.complex ? { real: "C.re", imag: "C.im", arg: "C.arg", conj: "C.conj" }[f] : null;
      const degrees = f === "arg" && this.degrees ? " * 180 / Math.PI" : "";
      return this.numbers(args, (x) => code ? `(${code}(${x})${degrees})` : { real: x, imag: `(0 * ${x})`, arg: `(Math.atan2(0, ${x})${degrees})`, conj: x }[f]);
    }
    if (f === "distance" || f === "midpoint") {
      needs(2);
      return this.each(args, (a, b) => {
        const isPlace = (value) => value.kind === "point" || value.kind === "matrix" && value.columns === 1;
        if (!isPlace(a) || !isPlace(b)) throw new MathError(`${f} needs two matrices with one column`);
        if (f === "midpoint") return this.multiply(this.add(a, b, "+"), literal(0.5));
        return this.norm(this.add(a, b, "-"));
      });
    }
    if (f === "hypot") return this.numbers(args, (...js) => `Math.hypot(${js.map((x) => this.real(x)).join(", ")})`);
    if (f === "log") {
      if (args.length === 1) return this.numbers(args, (x) => this.complex ? `C.log(${x}, 10)` : `Math.log10(${x})`);
      needs(2);
      return this.numbers(args, (x, base) => `${this.complex ? "C" : "M"}.log(${x}, ${base})`);
    }
    if (f === "round") return this.numbers(args, (...js) => `M.round(${js.map((x) => this.real(x)).join(", ")})`);
    if (BINARY[f]) {
      needs(2);
      return this.numbers(args, (x, y) => `${BINARY[f]}(${this.real(x)}, ${this.real(y)})`);
    }
    needs(1);
    return this.numbers(args, (x) => {
      if (this.complex) {
        if (!COMPLEX[f]) return SIMPLE[f](this.real(x));
        if (this.degrees && ANGLE_IN.has(f)) return COMPLEX[f](`C.mul(${x}, Math.PI / 180)`);
        return this.degrees && ANGLE_OUT.has(f) ? `C.mul(${COMPLEX[f](x)}, 180 / Math.PI)` : COMPLEX[f](x);
      }
      if (!this.degrees) return SIMPLE[f](x);
      if (ANGLE_IN.has(f)) return SIMPLE[f](`${x} * Math.PI / 180`);
      return ANGLE_OUT.has(f) ? `(${SIMPLE[f](x)} * 180 / Math.PI)` : SIMPLE[f](x);
    });
  }

  aggregate(f, items) {
    if ((this.complex || items.some((item) => item.kind === "matrix")) && (f === "total" || f === "mean")) {
      const sum = items.reduce((a, b) => this.add(a, b, "+"));
      if (sum.kind === "matrix") return f === "total" ? sum : this.multiply(sum, literal(1 / items.length));
      return f === "total" ? sum : this.numbers([sum], (x) => `C.div(${x}, ${items.length})`);
    }
    return this.numbers(items, (...js) => `${AGGREGATES[f]}(${js.map((x) => this.real(x)).join(", ")})`);
  }

  /** Both ends are matrices with one column: of 2 numbers for the plane, of 3 for space. */
  segment(a, b, f) {
    const ends = [a, b];
    if (!ends.every(({ kind, rows, columns }) => kind === "matrix" && columns === 1 && (rows === 2 || rows === 3)) || a.rows !== b.rows) {
      throw new MathError(`${f} needs two 2×1 matrices in 2D, and two 3×1 matrices in 3D`);
    }
    return segment([...a.items, ...b.items]);
  }

  /** ‖a‖ with what is written below it: a value, "F", "*", or nothing, which is the same as 2. */
  norm(a, kind = null) {
    if (a.kind === "bool") throw new MathError("A norm needs a matrix");
    if (a.kind === "segment") {
      const half = a.items.length / 2;
      return this.norm(this.add(point(a.items.slice(half)), point(a.items.slice(0, half)), "-"), kind);
    }
    if (a.kind === "num") return this.numbers([a], (x) => this.complex ? `C.abs(${x})` : `Math.abs(${x})`);
    const size = (x) => this.complex ? `C.abs(${x})` : x;
    if (a.kind !== "matrix" || a.rows === 1 || a.columns === 1) {  // one column or row, also points and lists
      if (a.items.some((item) => item.kind !== "num")) throw new MathError("A norm needs a matrix");
      if (kind === "*" || kind === "F") kind = null;
      if (kind === null) return this.numbers(a.items, (...js) => `Math.hypot(${js.map(size).join(", ")})`);
      return this.numbers([kind, ...a.items], (p, ...js) => `M.norm(${this.real(p)}, ${js.map(size).join(", ")})`);
    }
    if (kind !== null && typeof kind !== "string") kind = this.constant(kind, "The kind of a norm");
    kind ??= 2;
    if (![1, 2, Infinity, "F", "*"].includes(kind)) throw new MathError("The norms of a matrix are 1, 2, ∞, F and *");
    return this.numbers(a.items, () => `L.norm(${matrixCode(a)}, ${typeof kind === "string" ? `"${kind}"` : kind})`);
  }

  callMatrix(f, args) {
    const [a, b] = args;
    if (f === "norm" && (args.length === 1 || args.length === 2)) return this.norm(a, b ?? null);
    if (args.length !== (f === "dot" || f === "cross" ? 2 : 1)) throw new MathError(`${f} needs ${f === "dot" || f === "cross" ? "two matrices with one column" : "one value"}`);
    if (f === "identity") {
      const n = this.constant(a, "The size of a matrix");
      if (!Number.isInteger(n) || n < 1 || n > 50) throw new MathError("The size of a matrix is a whole number up to 50");
      return matrix(n, n, matrices.identity(n).flat().map(literal));
    }
    if (f === "dot" || f === "cross") {
      const columns = args.map((value) => {
        if (value.kind === "num" || value.kind === "matrix" && value.rows !== 1 && value.columns !== 1) throw new MathError(`${f} needs matrices with one column`);
        return value.items;
      });
      const [v, w] = columns;
      if (v.length !== w.length) throw new MathError("The matrices have different sizes");
      const times = (i, j) => this.multiply(v[i], w[j]);
      if (f === "dot") return v.map((_, i) => times(i, i)).reduce((x, y) => this.add(x, y, "+"));
      if (v.length !== 3) throw new MathError("cross needs 3×1 matrices");
      return { ...a, items: [[1, 2], [2, 0], [0, 1]].map(([i, j]) => this.add(times(i, j), times(j, i), "-")) };
    }
    if (a.kind === "num" && (f === "det" || f === "trace" || f === "transpose")) return a;
    if (a.kind !== "matrix") throw new MathError(`${f} needs a matrix`);
    if (f === "transpose") return transpose(a);
    if (f === "rref") return this.matrixCall("rref", a);
    if (f === "rank") return this.numbers(a.items, () => `L.rank(${matrixCode(a)})`);
    if (a.rows !== a.columns) throw new MathError(`${f} needs a square matrix`);
    if (f === "trace") return Array.from({ length: a.rows }, (_, i) => a.items[i * (a.columns + 1)]).reduce((x, y) => this.add(x, y, "+"));
    if (f === "det") return this.numbers(a.items, () => `L.determinant(${matrixCode(a)})`);
    if (f === "inv") return this.matrixCall("inverse", a);
    if (freeOf(a).size) throw new MathError("The matrix cannot depend on a variable here");
    const values = evaluate({ js: `L.eigenvalues(${matrixCode(a)})` });
    if (!this.complex && values.some((v) => v instanceof complex.Complex)) throw new MathError("Some eigenvalues are complex: switch on complex numbers in the settings ⚙");
    return list(values.map(literal));
  }

  range(node, scope) {
    const a = this.constant(this.compile(node.a, scope), "The start of a list");
    const b = this.constant(this.compile(node.b, scope), "The end of a list");
    const next = node.next ? this.constant(this.compile(node.next, scope), "The step of a list") : a + (b < a ? -1 : 1);
    const step = next - a;
    const count = Math.floor((b - a) / step + 1e-9) + 1;
    if (!Number.isFinite(count)) throw new MathError("The list never ends");
    if (count > MAX_LIST) throw new MathError("The list is too long");
    return Array.from({ length: Math.max(0, count) }, (_, i) => literal(a + i * step));
  }

  derivative(f, at, order) {
    return this.entries([f, at], (g, x) =>
      this.complex ? `C.parts(($f) => M.derivative($f, C.real(${x}), ${order}), ${g})` : `M.derivative(${g}, ${x}, ${order})`);
  }

  matrix(rows) {
    if (rows.some((row) => row.length !== rows[0].length || row.length === 0)) throw new MathError("The rows of the matrix have different lengths");
    const items = rows.flat();
    return this.each(items, (...entries) => {  // with lists in it, a list of matrices
      if (entries.some((item) => item.kind !== "num")) throw new MathError("A matrix can only hold numbers");
      return matrix(rows.length, rows[0].length, entries);
    });
  }

  /** A[2, 1] is a number, A[2] a row. */
  entry({ rows, columns, items }, node, scope) {
    const places = (node.t === "list" ? node.items : [node]).map((item) => this.constant(this.compile(item, scope), "The place in a matrix"));
    const [i, j] = places;
    if (places.length > 2) throw new MathError("A matrix has rows and columns: A[2, 1]");
    if (!(i >= 1 && i <= rows) || j !== undefined && !(j >= 1 && j <= columns)) throw new MathError(`The matrix is ${rows}×${columns}`);
    if (j === undefined && columns === 1) return items[i - 1];
    return j === undefined ? list(items.slice((i - 1) * columns, i * columns)) : items[(i - 1) * columns + j - 1];
  }

  compile(node, scope) {
    switch (node.t) {
      case "num":
        return node.degree && this.degrees ? literal(1) : literal(node.v);
      case "id":
        return this.lookup(node.n, scope);
      case "neg": {
        const negate = (value) => value.items ? { ...value, items: value.items.map(negate) } : this.numbers([value], (x) => this.complex ? `C.neg(${x})` : `(-${x})`);
        return negate(this.compile(node.a, scope));
      }
      case "add":
      case "sub":
        return this.add(this.compile(node.a, scope), this.compile(node.b, scope), node.t === "add" ? "+" : "-");
      case "mul":
        return this.each([this.compile(node.a, scope), this.compile(node.b, scope)], (a, b) => {
          const isDot = node.isDot && a.kind === "matrix" && b.kind === "matrix" && a.columns === 1 && b.columns === 1 && a.rows === b.rows && a.rows > 1;
          return isDot ? this.callMatrix("dot", [a, b]) : this.multiply(a, b);
        });
      case "entrywise":
        return this.each([this.compile(node.a, scope), this.compile(node.b, scope)], (a, b) => {
          if (a.kind !== "matrix" || b.kind !== "matrix") return this.multiply(a, b);
          if (a.rows !== b.rows || a.columns !== b.columns) throw new MathError("⊙ needs matrices of the same size");
          return matrix(a.rows, a.columns, a.items.map((item, i) => this.multiply(item, b.items[i])));
        });
      case "fn":
        throw new MathError(`${node.n} is a function, write ${node.n}(...)`);
      case "part": {  // of U, S, V = ...
        const whole = this.variable(node.of);
        if (whole.kind !== "list" || whole.items.length !== node.count) {
          throw new MathError(`There are ${node.count} names, but ${whole.kind === "list" ? `${whole.items.length} values` : "only one value"}`);
        }
        return whole.items[node.k];
      }
      case "norm": {
        const kind = node.kind === null || typeof node.kind === "string" ? node.kind : this.compile(node.kind, scope);
        return this.norm(this.compile(node.a, scope), kind);
      }
      case "cross": {
        const values = [this.compile(node.a, scope), this.compile(node.b, scope)];
        const hasThree = (value) => value.kind === "point" && value.items.length === 3 || value.kind === "matrix" && value.items.length === 3;
        return this.each(values, (a, b) => hasThree(a) && hasThree(b) ? this.callMatrix("cross", [a, b]) : this.multiply(a, b));
      }
      case "div":
        return this.each([this.compile(node.a, scope), this.compile(node.b, scope)], (a, b) => {
          const divide = (m) => this.numbers([m, b], (x, y) => this.operation(x, "/", y));
          if (b.kind === "matrix") throw new MathError("Multiply by the inverse A^{-1} instead of dividing by a matrix");
          return a.kind === "point" || a.kind === "matrix" ? { ...a, items: a.items.map(divide) } : divide(a);
        });
      case "pow":
        return this.power(node, scope);
      case "root":
        if (this.compile(node.a, scope).kind === "matrix") return this.power({ a: node.a, b: { t: "div", a: { t: "num", v: 1 }, b: node.n } }, scope);
        return this.numbers([this.compile(node.a, scope), this.compile(node.n, scope)], (a, n) => this.complex ? `C.pow(${a}, C.div(1, ${n}))` : `M.root(${a}, ${n})`);
      case "fact":
        return this.numbers([this.compile(node.a, scope)], (x) => `M.fact(${this.real(x)})`);
      case "call":
        return this.call(node, scope);
      case "prime": {
        if (node.args.length !== 1) throw new MathError(`${node.f}' needs one value`);
        const v = " ";  // not a name that a formula can contain
        const f = this.lambda(v, { t: "call", f: node.f, args: [{ t: "id", n: v }] }, scope);
        const at = this.compile(node.args[0], scope);
        return this.derivative(f, at, node.order);
      }
      case "diff": {
        const at = this.lookup(node.v, scope);
        let a = node.a;
        if (a.t === "id" && a.n !== node.v && ["y", "z"].includes(a.n) && !scope.has(a.n) && !this.definitions.has(a.n) && this.free.has(a.n)) {
          a = this.dependent.get(a.n);  // dy/dx with y = ... in another row
          if (!a) throw new MathError(`Write ${node.a.n} = ... in another row first`);
        }
        return this.derivative(this.lambda(node.v, a, scope, true), at, node.order);
      }
      case "int":
        return this.entries([this.lambda(node.v, node.a, scope), this.compile(node.lo, scope), this.compile(node.hi, scope)],
          (f, a, b) => this.complex ? `C.parts(($f) => M.integrate($f, C.real(${a}), C.real(${b})), ${f})` : `M.integrate(${f}, ${a}, ${b})`);
      case "sum":
      case "prod":
        return this[node.t === "sum" ? "entries" : "numbers"]([this.lambda(node.v, node.a, scope), this.compile(node.lo, scope), this.compile(node.hi, scope)],
          (f, a, b) => `${this.complex ? "C" : "M"}.accumulate(${this.real(a)}, ${this.real(b)}, ${f}, ${node.t === "prod"})`);
      case "tuple": {
        if (node.items.length > 3) throw new MathError("A point has 2 or 3 coordinates");
        return this.each(node.items.map((item) => this.compile(item, scope)), (...items) => {
          if (items.some((item) => item.kind !== "num")) throw new MathError("The coordinates of a point must be numbers");
          return point(items);
        });
      }
      case "matrix":
        return this.matrix(node.rows.map((row) => row.map((item) => this.compile(item, scope))));
      case "list": {
        const items = node.items.flatMap((item) => item.t === "range" ? this.range(item, scope) : [this.compile(item, scope)]);
        // [[1, 2], [3, 4]] is a matrix
        if (items.length && items.every((item) => item.kind === "list")) return this.matrix(items.map((item) => item.items));
        if (items.some((item) => item.kind === "list") || items.some((item) => item.kind === "matrix") && !items.every((item) => item.kind === "matrix")) throw new MathError("A list cannot hold another list");
        return list(items);
      }
      case "index": {
        const items = this.compile(node.a, scope);
        if (items.kind === "matrix") return this.entry(items, node.i, scope);
        if (items.kind !== "list") throw new MathError("Only lists have items");
        return this.each([this.compile(node.i, scope)], (i) => items.items[this.constant(i, "The place in a list") - 1] ?? literal(NaN));
      }
      case "coord":
        return this.each([this.compile(node.a, scope)], (a) => {
          if (a.kind !== "point" || !a.items[node.i]) throw new MathError(`Only points have .${"xyz"[node.i]}`);
          return a.items[node.i];
        });
      case "cmp":
        return this.compare(node, scope);
      case "cases":
        return this.cases(node, scope);
      default:
        throw new MathError("Cannot read this formula");
    }
  }
}

// ---- results as text -----------------------------------------------------------------------------------

const UNDEFINED = "\\text{undefined}";

/** A number as LaTeX, by default with up to 10 digits. */
export function formatNumber(v, precision = 10) {
  if (v instanceof complex.Complex) return formatComplex(v, precision);
  if (!Number.isFinite(v)) return UNDEFINED;
  if (Math.abs(v) < 1e-13) return "0";
  const rounded = Number(v.toPrecision(precision));
  const size = Math.abs(rounded);
  if (size >= 1e12 || size < 1e-5) {
    const [digits, exponent] = rounded.toExponential().split("e");
    return `${digits}\\times10^{${Number(exponent)}}`;
  }
  return String(rounded);
}

function formatComplex({ re, im }, precision) {
  if (!Number.isFinite(re) || !Number.isFinite(im)) return UNDEFINED;
  const size = Math.hypot(re, im);
  const [x, y] = [re, im].map((v) => Math.abs(v) < 1e-13 || Math.abs(v) < 1e-14 * size ? 0 : v);
  if (y === 0) return formatNumber(x, precision);
  const imaginary = `${Math.abs(y) === 1 ? "" : formatNumber(Math.abs(y), precision)}i`;
  if (x === 0) return y < 0 ? `-${imaginary}` : imaginary;
  return `${formatNumber(x, precision)}${y < 0 ? "-" : "+"}${imaginary}`;
}

function formatValue(value) {
  if (value.kind === "matrix") {
    const { rows, columns, items } = value;
    if (rows > 12 || columns > 12) return `\\text{${rows}×${columns} matrix}`;
    const numbers = items.map(evaluate);
    // Rounding errors beside larger numbers: e^A e^{-A} is 1 and 0.
    const least = 1e-12 * Math.min(1, Math.max(...numbers.map(complex.abs)));
    const entries = numbers.map((v) => formatNumber(complex.abs(v) < least ? 0 : v, 6));
    return `\\begin{bmatrix}${Array.from({ length: rows }, (_, i) => entries.slice(i * columns, (i + 1) * columns).join(" & ")).join("\\\\ ")}\\end{bmatrix}`;
  }
  if (value.isPath) return `\\left[\\ldots,\\ ${formatValue(value.items.at(-1))}\\right]`;  // only where it ends
  if (value.kind === "list") {
    const most = value.items.some((item) => item.kind === "matrix") ? 3 : 10;
    const shown = value.items.slice(0, most).map(formatValue).join(",\\ ");
    return `\\left[${shown}${value.items.length > most ? ",\\ \\ldots" : ""}\\right]`;
  }
  if (value.kind === "point") return `\\left(${value.items.map(formatValue).join(",\\ ")}\\right)`;
  return formatNumber(evaluate(value));
}

// ---- regressions ---------------------------------------------------------------------------------------

/** Finds the values of names for which the model is the closest to the data (Levenberg-Marquardt). */
function fit(compiler, node, names) {
  const inner = new Map(names.map((n, i) => [n, num(`p[${i}]`, new Set(["p"]))]));
  const data = compiler.compile(node.a, new Map());
  const model = compiler.compile(node.b, inner);
  if (data.kind !== "list") throw new MathError("The left side must be a list");
  const rest = compiler.forPlot(compiler.add(data, model, "-"));
  const residuals = toFunction({ js: `[${rest.items.map((item) => item.js).join(", ")}]` }, "p");
  const count = names.length;
  if (rest.items.length < count) throw new MathError("There are too few points");
  const cost = (r) => r.reduce((sum, v) => sum + v * v, 0);

  let best = null;
  for (const start of [1, 0.1, -1, 5, -0.1, 20]) {
    let p = names.map((_, i) => start * (1 + 0.1 * i));
    let r = residuals(p);
    let error = cost(r);
    if (!Number.isFinite(error)) continue;
    let damping = 1e-3;
    for (let step = 0; step < 200 && damping < 1e12; step++) {
      const columns = p.map((v, i) => {
        const h = 1e-6 * Math.max(1, Math.abs(v));
        const moved = residuals(p.with(i, v + h));
        return moved.map((value, k) => (value - r[k]) / h);
      });
      const matrix = columns.map((a, i) => columns.map((b, j) => a.reduce((sum, v, k) => sum + v * b[k], 0) * (i === j ? 1 + damping : 1) + (i === j ? 1e-15 : 0)));
      const delta = solve(matrix, columns.map((a) => -a.reduce((sum, v, k) => sum + v * r[k], 0)));
      const next = p.map((v, i) => v + delta[i]);
      const nextResiduals = residuals(next);
      const nextError = cost(nextResiduals);
      if (nextError <= error) {
        const gain = error - nextError;
        [p, r, error] = [next, nextResiduals, nextError];
        damping /= 10;
        if (gain <= 1e-14 * error || error < 1e-28) break;
      }
      else damping *= 10;
    }
    if (!best || error < best.error * 0.999) best = { p, error };
  }
  if (!best) throw new MathError("No fit found");
  const values = data.items.map((item) => compiler.constant(item, "The data"));
  const mean = runtime.mean(...values);
  const spread = values.reduce((sum, v) => sum + (v - mean) ** 2, 0);
  return { values: best.p, r2: spread > 0 ? 1 - best.error / spread : NaN };
}

function solve(matrix, right) {
  const rows = matrix.map((row, i) => [...row, right[i]]);
  const n = rows.length;
  for (let c = 0; c < n; c++) {
    let pivot = c;
    for (let i = c + 1; i < n; i++) if (Math.abs(rows[i][c]) > Math.abs(rows[pivot][c])) pivot = i;
    [rows[c], rows[pivot]] = [rows[pivot], rows[c]];
    if (rows[c][c] === 0) continue;
    for (let i = 0; i < n; i++) {
      if (i === c) continue;
      const factor = rows[i][c] / rows[c][c];
      for (let k = c; k <= n; k++) rows[i][k] -= factor * rows[c][k];
    }
  }
  return rows.map((row, i) => row[i] === 0 ? 0 : row[n] / row[i]);
}

// ---- rows ----------------------------------------------------------------------------------------------

const own = (js) => num(js, new Set([js]));
const FREE = {
  none: new Map(),
  "2d": new Map([["x", own("x")], ["y", own("y")], ["r", own("r")], ["theta", own("theta")], ["t", own("t")]]),
  "3d": new Map([["x", own("x")], ["y", own("y")], ["z", own("z")], ["t", own("t")], ["u", own("u")], ["v", own("v")],
    ["r", num("Math.hypot(x, y)", new Set(["x", "y"]))], ["theta", num("Math.atan2(y, x)", new Set(["x", "y"]))]]),
};
const AXES = { none: [], "2d": ["x", "y", "r", "theta"], "3d": ["x", "y", "z", "r", "theta"] };

const isNumber = (node) => node.t === "num" && Number.isFinite(node.v) || node.t === "neg" && node.a.t === "num" && Number.isFinite(node.a.v);
const numberOf = (node) => node.t === "neg" ? -node.a.v : node.v;

function walk(node, visit) {
  if (!node || typeof node !== "object") return;
  if (Array.isArray(node)) { for (const item of node) walk(item, visit); return; }
  if (node.t) visit(node);
  for (const value of Object.values(node)) if (value && typeof value === "object") walk(value, visit);
}

/** Whether what is behind the first equals sign depends on one of the names. */
function isAbout(latex, names) {
  try {
    const tokens = tokenize(latex);
    return tokens.slice(tokens.findIndex(({ k, v }) => k === "op" && v === "=") + 1).some(({ k, v }) => k === "id" && names.includes(v));
  }
  catch {
    return true;
  }
}

/** "2+2=" asks for the value of 2+2; "y=" is the beginning of an equation. */
function withoutEqualsSign(latex) {
  const match = /^(.*[^<>=\s])\s*=\s*(\\placeholder\{[^}]*\})?\s*$/s.exec(latex);
  return match && !/^\s*\\?[a-zA-Z]+(_\{?\w+\}?)?\s*$/.test(match[1]) ? match[1] : latex;
}

/**
 * Works out the rows of a scene: one result per row with any of
 *   error, missing (names without a value), value (LaTeX), found (the value lists what a regression has found), slider (the number a row like a = 2 sets), name (what it
 *   defines), plots (see compile2d and compile3d), ranges (names of the parameters whose range can be set).
 */
export function analyze(scene) {
  const { mode, rows } = scene;
  const results = rows.map(() => ({ plots: [] }));
  const definitions = new Map();
  const statements = rows.map((row) => row.type === "note" || !row.latex?.trim() ? null : withoutEqualsSign(row.latex));
  const headers = statements.map((latex) => latex && functionHeader(latex));
  headers.forEach((header, i) => {  // f(x, y) = [1, 2, 3] after f was defined: the lines where it has these values
    if (header && headers.slice(0, i).some((other) => other?.name === header.name) && !isAbout(statements[i], header.params)) headers[i] = null;
  });
  const functions = new Map(headers.filter(Boolean).map((header) => [header.name, header.params]));

  const nodes = statements.map((latex, i) => {
    if (!latex) return null;
    try {
      const header = headers[i];
      if (header) {
        const node = parse(latex, (n) => functions.get(n));
        if (node.t !== "cmp" || node.ops.length !== 1) throw new MathError("Cannot read this formula");
        define(header.name, { node: node.items[1], params: header.params, row: i });
        return { t: "function", ...header, node: node.items[1] };
      }
      const node = parse(latex, (n) => functions.get(n));
      if (node.t === "several") {
        const whole = ` ${node.names}`;  // not a name that a formula can contain
        for (const n of node.names) if (AXES[mode].includes(n) || n === "e" || n === "pi") throw new MathError(`${plainName(n)} already has a meaning`);
        node.names.forEach((n, k) => define(n, { node: { t: "part", of: whole, k, count: node.names.length }, row: i }));
        define(whole, { node: node.node, row: i });
        return { ...node, whole };
      }
      if (node.t === "cmp" && node.ops.length === 1 && node.ops[0] === "=" && node.items[0].t === "id") {
        const n = node.items[0].n;
        if (!AXES[mode].includes(n)) {
          if (n === "e" || n === "pi") throw new MathError(`${n === "pi" ? "π" : n} already has a value`);
          define(n, { node: node.items[1], row: i });
          return { t: "variable", name: n, node: node.items[1] };
        }
      }
      return node;
    }
    catch (error) {
      fail(i, error);
      return null;
    }
  });

  function define(n, definition) {
    if (definitions.has(n)) throw new MathError(`${n} is defined twice`);
    definitions.set(n, definition);
  }

  function fail(i, error) {
    if (!(error instanceof MathError || error instanceof RangeError || error instanceof SyntaxError)) throw error;
    results[i].error = error instanceof MathError ? error.message : "This formula is too big";
    results[i].plots = [];
  }

  const compiler = new Compiler(FREE[mode], definitions, scene);
  for (const node of nodes) {
    if (node?.t !== "cmp" || node.ops.length !== 1 || node.ops[0] !== "=") continue;
    for (const [left, right] of [node.items, [...node.items].reverse()]) {
      if (left.t === "id" && !compiler.dependent.has(left.n) && !mentions(right, left.n)) compiler.dependent.set(left.n, right);
    }
  }
  const fits = new Map();  // name -> the row of the regression that finds it
  nodes.forEach((node, i) => {
    if (node?.t !== "fit") return;
    const bound = new Set();
    walk(node.b, (part) => { if (["sum", "prod", "int"].includes(part.t)) bound.add(part.v); });
    const names = new Set();
    walk(node, (part) => { if (part.t === "id" && !definitions.has(part.n) && !bound.has(part.n) && !["e", "pi", ...scene.complex ? ["i"] : []].includes(part.n)) names.add(part.n); });
    node.names = [...names];
    for (const n of names) if (!fits.has(n)) fits.set(n, i);
  });
  const fitted = new Map();
  const runFit = (i) => {
    if (!fitted.has(i)) {
      fitted.set(i, null);
      if (nodes[i].names.length) fitted.set(i, fit(compiler, nodes[i], nodes[i].names));
    }
    return fitted.get(i);
  };
  compiler.fitted = (n) => {
    if (!fits.has(n)) return null;
    const result = runFit(fits.get(n));
    return result ? literal(result.values[nodes[fits.get(n)].names.indexOf(n)]) : null;
  };

  nodes.forEach((node, i) => {
    if (!node) return;
    const result = results[i];
    compiler.undefined = new Set();
    try {
      if (node.t === "fit") {
        const found = runFit(i);
        if (!found) throw new MathError("There is nothing to find: use a name without a value");
        result.found = true;
        result.value = nodes[i].names.map((n, k) => `${nameToLatex(n)}=${formatNumber(Number(found.values[k].toPrecision(6)))}`)
          .concat(`R^2=${formatNumber(Number(found.r2.toPrecision(4)))}`).join(",\\ ");
        return;
      }
      if (node.t === "several") {
        const parts = node.names.map((n, k) => compiler.compile({ t: "part", of: node.whole, k, count: node.names.length }, new Map()));
        if (parts.some((part) => freeOf(part).size || isPicture(part))) return;
        if (parts.reduce((sum, part) => sum + (part.columns ?? part.items?.length ?? 1), 0) > 9) return;  // too wide; each of them can be shown by its name
        result.found = true;
        result.value = node.names.map((n, k) => `${nameToLatex(n)}=${formatValue(parts[k])}`).join(",\\ ");
        return;
      }
      if (node.t === "variable") {
        result.name = node.name;
        result.simple = isSimple(node.node);
        if (isNumber(node.node)) {
          if (!rows[i].fixed) result.slider = numberOf(node.node);
          return;
        }
        const value = compiler.compile(node.node, new Map());
        result.isPath = value.isPath;
        if (freeOf(value).size === 0 && leaves(value).every((leaf) => leaf.kind === "num")) {
          result.value = holdsPictures(value) ? null : formatValue(value);
          if (result.simple) result.value = null;
          if (isDrawn(value)) result.plots = plotsOf(value, node.node);
        }
        return;
      }
      if (node.t === "function") {
        result.name = node.name;
        const body = new Map(node.params.map((param) => [param, own("x")]));
        if (mode === "2d" && node.params.length === 1) {
          const value = compiler.forPlot(compiler.compile(node.node, body));
          if (value.kind === "matrix") return;
          if (leaves(value).every((leaf) => leaf.kind === "num") && !holdsPoints(value) && [...freeOf(value)].every((n) => n === "x")) {
            const isSideways = node.params[0] === "y";  // f(y) = ... goes along the axis of y
            result.plots = each(value, (item) => ({ type: isSideways ? "x" : "y", f: toFunction(item, "x"), name: node.name }));
          }
        }
        else if (mode === "3d" && node.params.join() === "x,y") {  // others, such as X(u, t), are parts of something
          const { items: [body], only } = restrictions(compiler, [node.node]);
          const value = compiler.forPlot(compiler.compile(body, new Map()));
          if (value.kind === "matrix") return;
          if (!holdsPoints(value) && [...freeOf(value)].every((n) => n === "x" || n === "y")) {
            result.plots = each(value, (item) => ({ type: "surface", axis: 2, f: toFunction(item, "x", "y"), only }));
          }
        }
        else compiler.compile(node.node, new Map(node.params.map((param) => [param, own("x")])));
        return;
      }
      if (node.t === "cmp") {
        if (mode === "2d") result.plots = compare2d(compiler, node);
        else if (mode === "3d") result.plots = compare3d(compiler, node);
        else compiler.compare(node, new Map());
        return;
      }
      const value = compiler.compile(node, new Map());
      result.isPath = value.isPath;
      if (leaves(value).some((leaf) => leaf.kind === "bool")) return;
      if (freeOf(value).size === 0) {
        if (!isSimple(node) && !holdsPictures(value)) result.value = formatValue(value);
        if (isDrawn(value)) result.plots = plotsOf(value, node);
      }
      else if (mode !== "none") result.plots = plotsOf(value, node);
    }
    catch (error) {
      fail(i, error);
    }
    finally {
      if (compiler.undefined.size) {
        result.missing = [...compiler.undefined];
        result.error = `${result.missing.map(plainName).join(", ")} ${result.missing.length > 1 ? "have" : "has"} no value`;
        result.plots = [];
        result.value = null;
      }
      if (result.isPath && !/=\s*$/.test(rows[i].latex)) result.value = null;  // it is there to be drawn
      delete result.isPath;
      const written = (latex) => latex.replace(/\\(left|right|mleft|mright|imaginaryI)/g, (_, name) => name === "imaginaryI" ? "i" : "").replace(/[\s{}]/g, "");
      if (result.value && !result.found && !/=\s*$/.test(rows[i].latex) && written(statements[i]).split("=").at(-1) === written(result.value)) result.value = null;  // 1+i is 1+i
      if (result.plots.length > MAX_PLOTS) result.plots.length = MAX_PLOTS;
      const ranges = new Set(result.plots.flatMap((plot) => plot.params ?? []));
      if (ranges.size) result.ranges = [...ranges];
    }
  });

  if (mode === "none") {  // a notebook is full of formulas that are not meant to be calculated
    for (const result of results) {
      delete result.error;
      if (result.value === UNDEFINED) delete result.value;
    }
  }
  return results;

  function isDrawn(value) {
    return mode !== "none" && (holdsPoints(value) || holdsPictures(value) || value.isPath || each(value, (item) => isColumn(item, mode)).every(Boolean) || mode === "2d" && isComplex(value));
  }

  function plotsOf(value, node) {
    if (value.isPath) {
      const size = value.items[0].items?.length ?? 1;
      return size < 2 ? [] : plotsOf({ kind: "path", items: value.items.flatMap((item) => item.items), size, every: 1 }, node);
    }
    if (value.kind === "list" && value.items.some((item) => item.kind === "matrix" || item.kind === "path" || item.kind === "heatmap")) return value.items.flatMap((item) => plotsOf(item, node));
    if (value.kind === "path") {
      const numbers = value.items.map(evaluate);
      const points = Array.from({ length: numbers.length / value.size }, (_, i) => numbers.slice(i * value.size, (i + 1) * value.size));
      if (mode === "2d") return [{ type: "path", points: points.map((p) => p.slice(0, 2)), every: value.every }];
      return [{ type: "path3", points: points.map((p) => [...p, 0].slice(0, 3)), every: value.every }];
    }
    if (value.kind === "heatmap") {
      if (mode !== "2d") throw new MathError("heatmap is drawn in 2D");
      return [{ type: "heatmap", rows: value.rows, columns: value.columns, at: value.at, values: compiler.forPlot(value).items.map(evaluate) }];
    }
    if (holdsPictures(value)) {
      onlyUses(value, [], "Its ends cannot depend on a variable; a slider is fine");
      return each(compiler.forPlot(value), ({ items }) => {
        const ends = items.map(evaluate);
        const half = ends.length / 2;
        const [from, to] = [ends.slice(0, half), ends.slice(half)];
        if (half !== (mode === "2d" ? 2 : 3)) throw new MathError(mode === "2d" ? "In 2D both ends are 2×1 matrices" : "In 3D both ends are 3×1 matrices");
        if (value.isArrow || value.items[0]?.isArrow) return { type: mode === "2d" ? "arrow" : "arrow3", from, to };
        return { type: mode === "2d" ? "segment" : "segment3", from, to };
      });
    }
    if (isColumn(value, mode) && freeOf(value).size) {  // the points of a curve or a surface, such as e^{At}p
      const place = point(value.items);
      return mode === "2d" ? expression2d(compiler, place, node) : expression3d(compiler.forPlot(place));
    }
    if (value.kind === "matrix") {
      const items = isColumn(value, mode) ? compiler.forPlot(value).items.map(evaluate) : null;
      return !items ? [] : mode === "2d" ? [{ type: "arrow", to: items }] : [{ type: "arrow3", to: [...items, 0].slice(0, 3) }];
    }
    return mode === "2d" ? expression2d(compiler, value, node) : mode === "3d" ? expression3d(compiler.forPlot(value)) : [];
  }
}

/** Already written as its own value, such as 5, (1, 2) or a matrix of numbers. */
const isSimple = (node) => isNumber(node) || node.t === "tuple" || node.t === "list" && node.items.every((item) => item.t !== "range" && isSimple(item)) ||
  node.t === "matrix" && node.rows.flat().every(isNumber);
/** A number or a list of numbers that are not all real. */
const isComplex = (value) => !holdsPoints(value) && value.kind !== "matrix" && freeOf(value).size === 0 && leaves(value).some((leaf) => leaf.kind === "num" && evaluate(leaf) instanceof complex.Complex);
/** A column of as many numbers as there are axes; in space also of two. */
const isColumn = (value, mode) => value.kind === "matrix" && value.columns === 1 && (value.rows === 2 || value.rows === 3 && mode === "3d");
const leaves = (value) => value.items ? value.items.flatMap(leaves) : [value];
const holdsPoints = (value) => value.kind === "point" || value.kind === "list" && value.items.some(holdsPoints);
/** What has no value to show, and is only drawn. */
const isPicture = (value) => ["segment", "path", "heatmap"].includes(value.kind);
const holdsPictures = (value) => isPicture(value) || value.kind === "list" && value.items.some(holdsPictures);
const each = (value, f) => value.kind === "list" ? value.items.map(f) : [f(value)];
export const plainName = (n) => ({ theta: "θ", pi: "π", alpha: "α", beta: "β", gamma: "γ", phi: "φ", omega: "ω", lambda: "λ", mu: "μ", sigma: "σ" }[n] ?? n);
export function nameToLatex(n) {
  const [base, sub] = n.split("_");
  const latex = base.length > 1 ? `\\${base}` : base;
  return sub ? `${latex}_{${sub}}` : latex;
}

const mentions = (node, n) => {
  let found = false;
  walk(node, (part) => { if (part.t === "id" && part.n === n) found = true; });
  return found;
};

function onlyUses(value, allowed, hint) {
  const other = [...freeOf(value)].filter((n) => !allowed.includes(n));
  if (other.length) throw new MathError(hint ?? `${other.map(plainName).join(", ")} cannot be used here`);
}

function constantPoints(value) {
  return each(value, (item) => item.items.map(evaluate));
}

/**
 * 2D plots: {type: "y"|"x", f}              y = f(x), x = f(y)
 *           {type: "curve", x, y, params}   functions of t, or of θ for polar curves
 *           {type: "points", points, node}  node when it is a single point written with coordinates
 *           {type: "arrow", from, to}       an arrow; without from it begins at (0, 0), for a matrix with one column
 *           {type: "path", points, every}   a line through points, with a dot at every so many of them
 *           {type: "heatmap", rows, columns, at, values}   at is its lower left corner
 *           {type: "segment", from, to}     a line between two places
 *           {type: "implicit", f}           f(x, y) = 0
 *           {type: "region", test, borders: [{f, strict}]}
 */
function expression2d(compiler, original, node) {
  if (compiler.complex && !holdsPoints(original)) {  // complex numbers are points of the plane
    const free = [...freeOf(original)];
    if (isComplex(original)) return [{ type: "points", points: each(original, (item) => [complex.re(evaluate(item)), complex.im(evaluate(item))]), node: null }];
    if (free.length === 1 && free[0] === "t") {
      return each(original, (item) => ({ type: "curve", x: toFunction({ js: `C.re(${item.js})` }, "t"), y: toFunction({ js: `C.im(${item.js})` }, "t"), params: ["t"] }));
    }
  }
  const value = compiler.forPlot(original);
  if (holdsPoints(value)) {
    if (leaves(value).length !== 2 * each(value, () => 0).length) throw new MathError("Points have 2 coordinates here; for 3 use a 3D scene");
    onlyUses(value, ["t"], "Use t for the points of a curve: (cos t, sin t)");
    if (freeOf(value).size === 0) return [{ type: "points", points: constantPoints(value), node: node.t === "tuple" ? node : null }];
    return each(value, (item) => ({ type: "curve", x: toFunction(item.items[0], "t"), y: toFunction(item.items[1], "t"), params: ["t"] }));
  }
  if (freeOf(value).has("theta")) onlyUses(value, [], "For a polar curve write r = ...");
  onlyUses(value, ["x"], "Write an equation, such as y = ...");
  return each(value, (item) => ({ type: "y", f: toFunction(item, "x") }));
}

function compare2d(compiler, node) {
  const scope = new Map();
  if (node.ops.length === 1 && node.ops[0] === "=") {
    for (const [left, right] of [node.items, [...node.items].reverse()]) {
      if (left.t !== "id" || mentions(right, left.n)) continue;
      const value = compiler.forPlot(compiler.compile(right, scope));
      if (holdsPoints(value) || value.kind === "matrix" || leaves(value).some((leaf) => leaf.kind !== "num")) throw new MathError("The two sides do not match");
      const free = [...freeOf(value)];
      const uses = (n) => free.every((other) => other === n);
      if (left.n === "y" && uses("x")) return each(value, (item) => ({ type: "y", f: toFunction(item, "x") }));
      if (left.n === "x" && uses("y")) return each(value, (item) => ({ type: "x", f: toFunction(item, "y") }));
      if (left.n === "r" && uses("theta")) {
        const turn = compiler.degrees ? " * Math.PI / 180" : "";
        return each(value, (item) => {
          const along = (f) => toFunction({ js: `${item.js} * Math.${f}(theta${turn})` }, "theta");
          return { type: "curve", x: along("cos"), y: along("sin"), params: ["theta"] };
        });
      }
    }
  }
  // Everything else is a condition on the points of the plane.
  scope.set("r", num("Math.hypot(x, y)", new Set(["x", "y"])));
  scope.set("theta", num(compiler.degrees ? "(Math.atan2(y, x) * 180 / Math.PI)" : "Math.atan2(y, x)", new Set(["x", "y"])));
  const sides = node.items.map((item) => compiler.compile(item, scope));
  for (const side of sides) onlyUses(side, ["x", "y"]);
  const differences = node.ops.map((_, i) => compiler.forPlot(compiler.add(sides[i], sides[i + 1], "-")));
  if (differences.every((value) => freeOf(value).size === 0)) throw new MathError("There is nothing to draw: use x and y");
  if (node.ops.every((op) => op === "=")) return differences.flatMap((value) => each(value, (item) => ({ type: "implicit", f: toFunction(item, "x", "y") })));
  if (node.ops.includes("=")) throw new MathError("Use either = or inequalities");
  const test = compiler.compare(node, scope);
  return each(test, (item) => item).map((item, i) => ({
    type: "region",
    test: toFunction(item, "x", "y"),
    borders: differences.map((value, k) => ({ f: toFunction(value.kind === "list" ? value.items[i] : value, "x", "y"), strict: node.ops[k].length === 1 })),
  }));
}

/**
 * 3D plots: {type: "surface", axis, f, only}       the coordinate number axis as a function of the two others; only(x, y, z),
 *                                                  here and below, is negative where a condition does not hold
 *           {type: "patch", at, params}            at(u, v) = [x, y, z]
 *           {type: "curve3", at, params}           at(t) = [x, y, z]
 *           {type: "points3", points}
 *           {type: "arrow3", from, to}             an arrow; without from it begins at (0, 0, 0)
 *           {type: "path3", points, every}         as in 2D
 *           {type: "segment3", from, to}           a line between two places
 *           {type: "implicit3", f}                 f(x, y, z) = 0
 *           {type: "solid", sides: [{f, surface}]}  where every f(x, y, z) > 0; surface is {axis, f} if the side can be
 *                                                  written as one, else null
 */
function expression3d(value) {
  if (holdsPoints(value)) {
    const items = each(value, (item) => item).map((item) => item.items.length === 2 ? point([...item.items, literal(0)]) : item);
    const free = [...freeOf(value)];
    if (free.length === 0) return [{ type: "points3", points: items.map((item) => item.items.map(evaluate)) }];
    const at = (item, ...names) => toFunction({ js: `[${item.items.map((leaf) => leaf.js).join(", ")}]` }, ...names);
    if (free.length === 1 && free[0] === "t") return items.map((item) => ({ type: "curve3", at: at(item, "t"), params: ["t"] }));
    onlyUses(value, ["u", "v"], "Use t for a curve, u and v for a surface");
    return items.map((item) => ({ type: "patch", at: at(item, "u", "v"), params: ["u", "v"] }));
  }
  onlyUses(value, ["x", "y"], "Write an equation, such as z = ...");
  return each(value, (item) => ({ type: "surface", axis: 2, f: toFunction(item, "x", "y") }));
}

/**
 * Conditions such as {x < 1} that the sides of an equation are multiplied with. Returns the sides without them, {groups}: for
 * every {...} its alternatives, each a chain of functions of x, y and z that are positive where it holds, and all of them as
 * one function, only. Cutting a surface along them gives a smooth edge; undefined values would leave a jagged one.
 */
function restrictions(compiler, items) {
  const found = [];
  const strip = (node) => {
    if (node.t !== "mul") return node;
    const isCondition = node.b.t === "cases" && node.b.branches.every(([condition, value]) => condition?.t === "cmp" && !value && !condition.ops.includes("="));
    if (!isCondition) return node;
    found.push(node.b.branches.map(([condition]) => condition));
    return strip(node.a);
  };
  const stripped = items.map(strip);
  if (found.length === 0) return { items, groups: [], only: undefined };
  const groups = [];
  for (const alternatives of found) {
    const group = [];
    for (const { ops, items: parts } of alternatives) {
      const values = parts.map((part) => compiler.forPlot(compiler.compile(part, new Map())));
      // A list of conditions belongs to a list of surfaces, one by one: that is left to the formula.
      if (values.some((value) => value.kind !== "num" || [...freeOf(value)].some((n) => !["x", "y", "z"].includes(n)))) return { items, groups: [], only: undefined };
      group.push(ops.map((op, i) => sideOf(op, parts, values, i)));
    }
    groups.push(group);
  }
  const holds = (group, x, y, z) => Math.max(...group.map((chain) => Math.min(...chain.map(({ f }) => f(x, y, z)))));
  return { items: stripped, groups, only: (x, y, z) => Math.min(...groups.map((group) => holds(group, x, y, z))) };
}

/** One "<" of a chain as {f, surface}, see "solid"; for numbers, not lists. */
function sideOf(op, nodes, values, i) {
  const [small, large] = op.startsWith("<") ? [i, i + 1] : [i + 1, i];
  let surface = null;
  for (const [a, b] of [[i, i + 1], [i + 1, i]]) {
    const axis = nodes[a].t === "id" ? ["x", "y", "z"].indexOf(nodes[a].n) : -1;
    if (axis < 0 || surface) continue;
    const others = ["x", "y", "z"].filter((_, k) => k !== axis);
    if ([...freeOf(values[b])].every((n) => others.includes(n))) surface = { axis, f: toFunction(values[b], ...others) };
  }
  return { f: toFunction({ js: `(${values[large].js} - ${values[small].js})` }, "x", "y", "z"), surface };
}

function compare3d(compiler, original) {
  const { items: plain, groups, only } = restrictions(compiler, original.items);
  const node = { ...original, items: plain };
  if (node.ops.some((op) => op !== "=")) return solids(compiler, node, groups);
  if (node.ops.length === 1) {
    for (const [left, right] of [node.items, [...node.items].reverse()]) {
      const axis = left.t === "id" ? ["x", "y", "z"].indexOf(left.n) : -1;
      if (axis < 0 || mentions(right, left.n)) continue;
      const value = compiler.forPlot(compiler.compile(right, new Map()));
      if (holdsPoints(value) || value.kind === "matrix" || leaves(value).some((leaf) => leaf.kind !== "num")) throw new MathError("The two sides do not match");
      const others = ["x", "y", "z"].filter((_, i) => i !== axis);
      if ([...freeOf(value)].every((n) => others.includes(n))) return each(value, (item) => ({ type: "surface", axis, f: toFunction(item, ...others), only }));
    }
  }
  const sides = node.items.map((item) => compiler.compile(item, new Map()));
  return node.ops.flatMap((_, i) => {
    const difference = compiler.forPlot(compiler.add(sides[i], sides[i + 1], "-"));
    onlyUses(difference, ["x", "y", "z"]);
    if (freeOf(difference).size === 0) throw new MathError("There is nothing to draw: use x, y and z");
    return each(difference, (item) => ({ type: "implicit3", f: toFunction(item, "x", "y", "z"), only }));
  });
}

function solids(compiler, node, groups) {
  if (node.ops.includes("=")) throw new MathError("Use either = or inequalities");
  const values = node.items.map((item) => compiler.forPlot(compiler.compile(item, new Map())));
  for (const value of values) onlyUses(value, ["x", "y", "z"]);
  if (values.every((value) => freeOf(value).size === 0)) throw new MathError("There is nothing to draw: use x, y and z");
  const sides = node.ops.map((op, i) => {
    const [small, large] = op.startsWith("<") ? [i, i + 1] : [i + 1, i];
    const difference = compiler.numbers([values[large], values[small]], (x, y) => `(${x} - ${y})`);
    let surface = null;
    for (const [a, b] of [[i, i + 1], [i + 1, i]]) {
      const axis = node.items[a].t === "id" ? ["x", "y", "z"].indexOf(node.items[a].n) : -1;
      if (axis < 0 || surface) continue;
      const others = ["x", "y", "z"].filter((_, k) => k !== axis);
      if ([...freeOf(values[b])].every((n) => others.includes(n))) surface = each(values[b], (item) => ({ axis, f: toFunction(item, ...others) }));
    }
    return { f: each(difference, (item) => toFunction(item, "x", "y", "z")), surface };
  });
  const count = Math.max(...sides.map((side) => side.f.length));
  // Conditions without a choice are sides of the solid as well.
  const more = groups.filter((group) => group.length === 1).flatMap((group) => group[0]);
  const choices = groups.filter((group) => group.length > 1);
  const pick = (items, k) => items[items.length === 1 ? 0 : k];
  if (sides.some((side) => side.f.length !== 1 && side.f.length !== count)) throw new MathError("The lists have different lengths");
  return Array.from({ length: count }, (_, k) => ({
    type: "solid",
    sides: [...sides.map((side) => ({ f: pick(side.f, k), surface: side.surface && pick(side.surface, k) })), ...more],
    only: choices.length ? (x, y, z) => Math.min(...choices.map((group) => Math.max(...group.map((chain) => Math.min(...chain.map(({ f }) => f(x, y, z))))))) : undefined,
  }));
}
