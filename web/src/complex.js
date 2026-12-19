// Copyright (c) 2026 Dmytro Prytula
// SPDX-License-Identifier: MIT

// Arithmetic with complex numbers. A value is a JavaScript number while it is real, and a Complex only when it is not.

export class Complex {
  constructor(re, im) {
    this.re = re;
    this.im = im;
  }
}

export const make = (re, im) => im === 0 ? re : new Complex(re, im);
export const re = (z) => typeof z === "number" ? z : z.re;
export const im = (z) => typeof z === "number" ? 0 : z.im;
const both = (a, b) => typeof a === "number" && typeof b === "number";

/** The number, if z is one but for rounding errors; NaN otherwise. */
export const real = (z) => typeof z === "number" ? z : Math.abs(z.im) <= 1e-10 * (1 + Math.abs(z.re)) ? z.re : NaN;

export const add = (a, b) => both(a, b) ? a + b : make(re(a) + re(b), im(a) + im(b));
export const sub = (a, b) => both(a, b) ? a - b : make(re(a) - re(b), im(a) - im(b));
export const neg = (a) => typeof a === "number" ? -a : new Complex(-a.re, -a.im);
export const conj = (a) => typeof a === "number" ? a : new Complex(a.re, -a.im);
export const abs = (a) => typeof a === "number" ? Math.abs(a) : Math.hypot(a.re, a.im);
export const arg = (a) => Math.atan2(im(a), re(a));

export function mul(a, b) {
  if (typeof a === "number") return typeof b === "number" ? a * b : make(a * b.re, a * b.im);
  if (typeof b === "number") return make(a.re * b, a.im * b);
  return make(a.re * b.re - a.im * b.im, a.re * b.im + a.im * b.re);
}

export function div(a, b) {
  if (typeof b === "number") return typeof a === "number" ? a / b : make(a.re / b, a.im / b);
  const size = b.re * b.re + b.im * b.im;
  return make((re(a) * b.re + im(a) * b.im) / size, (im(a) * b.re - re(a) * b.im) / size);
}

export function exp(a) {
  if (typeof a === "number") return Math.exp(a);
  const size = Math.exp(a.re);
  return make(size * Math.cos(a.im), size * Math.sin(a.im));
}

export const ln = (a) => typeof a === "number" && a >= 0 ? Math.log(a) : make(Math.log(abs(a)), arg(a));
export const log = (a, base) => div(ln(a), ln(base));

export function sqrt(a) {
  if (typeof a === "number") return a >= 0 || Number.isNaN(a) ? Math.sqrt(a) : new Complex(0, Math.sqrt(-a));
  const size = abs(a);
  const x = Math.sqrt((size + Math.abs(a.re)) / 2);
  const y = Math.abs(a.im) / (2 * x);
  return a.re >= 0 ? make(x, a.im < 0 ? -y : y) : make(y, a.im < 0 ? -x : x);
}

export function pow(a, b) {
  if (both(a, b) && (a >= 0 || Number.isInteger(b))) return Math.pow(a, b);
  if (typeof b === "number" && Number.isInteger(b) && Math.abs(b) <= 1024) {  // exact for whole numbers: i^2 = -1
    let result = 1;
    let factor = a;
    for (let n = Math.abs(b); n > 0; n = Math.floor(n / 2)) {
      if (n % 2) result = mul(result, factor);
      factor = mul(factor, factor);
    }
    return b < 0 ? div(1, result) : result;
  }
  if (a === 0) return re(b) > 0 ? 0 : NaN;
  return exp(mul(b, ln(a)));
}

const I = new Complex(0, 1);

export const sinh = (a) => typeof a === "number" ? Math.sinh(a) : make(Math.sinh(a.re) * Math.cos(a.im), Math.cosh(a.re) * Math.sin(a.im));
export const cosh = (a) => typeof a === "number" ? Math.cosh(a) : make(Math.cosh(a.re) * Math.cos(a.im), Math.sinh(a.re) * Math.sin(a.im));
export const tanh = (a) => typeof a === "number" ? Math.tanh(a) : div(sinh(a), cosh(a));
export const sin = (a) => typeof a === "number" ? Math.sin(a) : make(Math.sin(a.re) * Math.cosh(a.im), Math.cos(a.re) * Math.sinh(a.im));
export const cos = (a) => typeof a === "number" ? Math.cos(a) : make(Math.cos(a.re) * Math.cosh(a.im), -Math.sin(a.re) * Math.sinh(a.im));
export const tan = (a) => typeof a === "number" ? Math.tan(a) : div(sin(a), cos(a));

const inside = (a, f, low, high) => typeof a === "number" && a >= low && a <= high ? f(a) : null;
export const arcsin = (a) => inside(a, Math.asin, -1, 1) ?? neg(mul(I, ln(add(mul(I, a), sqrt(sub(1, mul(a, a)))))));
export const arccos = (a) => inside(a, Math.acos, -1, 1) ?? sub(Math.PI / 2, arcsin(a));
export const arctan = (a) => typeof a === "number" ? Math.atan(a) : mul(div(I, 2), sub(ln(sub(1, mul(I, a))), ln(add(1, mul(I, a)))));
export const arsinh = (a) => typeof a === "number" ? Math.asinh(a) : ln(add(a, sqrt(add(mul(a, a), 1))));
export const arcosh = (a) => inside(a, Math.acosh, 1, Infinity) ?? ln(add(a, mul(sqrt(add(a, 1)), sqrt(sub(a, 1)))));
export const artanh = (a) => inside(a, Math.atanh, -1, 1) ?? div(sub(ln(add(1, a)), ln(sub(1, a))), 2);

/** Applies a calculation for real functions, such as an integral, to the two parts of a complex one. */
export const parts = (calculate, f) => make(calculate((x) => re(f(x))), calculate((x) => im(f(x))));

export function accumulate(lo, hi, f, isProduct) {
  if (!Number.isInteger(lo) || !Number.isInteger(hi) || hi - lo > 100_000) return NaN;
  let result = isProduct ? 1 : 0;
  for (let n = lo; n <= hi; n++) result = isProduct ? mul(result, f(n)) : add(result, f(n));
  return result;
}
