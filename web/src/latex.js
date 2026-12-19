// Copyright (c) 2026 Dmytro Prytula
// SPDX-License-Identifier: MIT

// LaTeX, as the formula editor writes it, to a syntax tree:
//   {t: "num", v}  {t: "id", n}  {t: "neg"|"not"|"fact", a}  {t: "add"|"sub"|"mul"|"cross"|"div"|"pow", a, b}
//   {t: "call", f, args}  {t: "prime", f, order, args}  {t: "tuple", items}  {t: "list", items}  {t: "range", a, step, b}
//   {t: "index", a, i}  {t: "coord", a, i}  {t: "root", a, n}  {t: "cmp", ops, items}  {t: "cases", branches: [[condition|null, value|null], ...]}
//   {t: "matrix", rows: [[...], ...]}
//   {t: "sum"|"prod", v, lo, hi, a}  {t: "int", v, lo, hi, a}  {t: "diff", v, order, a}  {t: "fit", a, b}
// Names are written without LaTeX: "x", "theta", "x_1", "f".

export class MathError extends Error {}

/** Functions written with a name. */
export const FUNCTIONS = new Set(["sin", "cos", "tan", "cot", "sec", "csc", "arcsin", "arccos", "arctan", "arccot", "arcsec",
  "arccsc", "sinh", "cosh", "tanh", "coth", "sech", "csch", "arsinh", "arcosh", "artanh", "ln", "log", "exp", "abs", "sign",
  "floor", "ceil", "round", "mod", "gcd", "lcm", "min", "max", "mean", "median", "total", "len", "stdev", "var", "sort",
  "nCr", "nPr", "gamma", "erf", "sqrt", "distance", "midpoint", "hypot",
  "real", "imag", "arg", "conj",
  "det", "inv", "transpose", "trace", "rank", "rref", "eigenvalues", "identity", "dot", "cross", "norm", "segment",
  "relu", "sigmoid", "gelu", "silu", "softplus", "softmax", "logsumexp", "grad", "hessian", "jacobian",
  "iterate", "descent", "momentum", "adam", "path", "arrow", "svd", "singularvalues", "eigenvectors", "pinv",
  "cond", "qr", "cholesky", "lowrank", "heatmap", "randn", "gauss", "entropy", "crossentropy", "kl",
  "conv"]);

/** Of these the first value can be the name of a function, and of path the second one. */
const TAKES_FUNCTION = new Set(["grad", "hessian", "jacobian", "iterate", "descent", "momentum", "adam", "path"]);

const FUNCTION_ALIASES = {
  asin: "arcsin", acos: "arccos", atan: "arctan", arctg: "arctan", tg: "tan", ctg: "cot", cotg: "cot", cosec: "csc",
  sh: "sinh", ch: "cosh", th: "tanh", asinh: "arsinh", acosh: "arcosh", atanh: "artanh", arcsinh: "arsinh", arccosh: "arcosh",
  arctanh: "artanh", sgn: "sign", signum: "sign", ceiling: "ceil", lg: "log", std: "stdev", lb: "log2",
  Re: "real", Im: "imag", inverse: "inv", tr: "trace", eig: "eigenvalues", determinant: "det", length: "len", conv2d: "conv", pseudo_inv: "pinv", pseudoinverse: "pinv",
};

const GREEK = new Set(("alpha beta gamma delta epsilon varepsilon zeta eta theta vartheta iota kappa lambda mu nu xi pi varpi " +
  "rho varrho sigma varsigma tau upsilon phi varphi chi psi omega Gamma Delta Theta Lambda Xi Pi Sigma Upsilon Phi Psi Omega " +
  "ell hbar").split(" "));
const IGNORED = new Set(["left", "right", "mleft", "mright", "bigl", "bigr", "Bigl", "Bigr", "big", "Big", "displaystyle",
  "textstyle", "limits", "nolimits", ",", ":", ";", "!", " ", "quad", "qquad", "thinspace", "medspace", "enspace", "bigm"]);
const SYMBOLS = {
  odot: "⊙", cdot: "*", times: "×", ast: "*", div: "/", le: "<=", leq: "<=", leqslant: "<=", ge: ">=", geq: ">=", geqslant: ">=",
  lt: "<", gt: ">", sim: "~", infty: "inf", lbrace: "{", rbrace: "}", "{": "{", "}": "}", lbrack: "[", rbrack: "]",
  Vert: "‖", lVert: "‖", rVert: "‖", "|": "‖", vert: "|", lvert: "|", rvert: "|", mid: "|", lfloor: "floor(", rfloor: ")floor", lceil: "ceil(", rceil: ")ceil",
  ldots: "...", dots: "...", cdots: "...", dotsc: "...", prime: "'", differentialD: "d", exponentialE: "e", imaginaryI: "i",
  lparen: "(", rparen: ")", degree: "deg", backslash: "\\\\", colon: ":", ne: "!=", neq: "!=",
};

/** LaTeX to tokens: {k: "num"|"id"|"op"|"cmd"|"open"|"close"|"func"|"d", v}; open and close are LaTeX's own braces. */
export function tokenize(latex) {
  const tokens = [];
  const push = (k, v) => tokens.push({ k, v });
  let i = 0;
  const group = () => {  // the raw text of {...} at i
    let depth = 0;
    const start = i;
    for (; i < latex.length; i++) {
      if (latex[i] === "\\") i++;
      else if (latex[i] === "{") depth++;
      else if (latex[i] === "}" && --depth === 0) return latex.slice(start + 1, i++);
    }
    throw new MathError("Unfinished formula");
  };
  while (i < latex.length) {
    const c = latex[i];
    if (/\s/.test(c) || c === "~" && tokens.length === 0) { i++; continue; }
    const number = /^(\d+(\.\d+)?|\.\d+)/.exec(latex.slice(i, i + 40));
    if (number) {
      let text = number[0];
      i += text.length;
      if (text.length === 40) { while (/\d/.test(latex[i] ?? "")) text += latex[i++]; }
      if (/^\d+$/.test(text) && latex[i] === "." && latex[i + 1] !== ".") i++;  // "2."
      push("num", Number(text));
      continue;
    }
    if (/[a-zA-Z]/.test(c)) { push("id", c); i++; continue; }
    if (c === "{") { push("open"); i++; continue; }
    if (c === "}") { push("close"); i++; continue; }
    if (c !== "\\") {
      if (latex.startsWith("...", i)) { push("op", "..."); i += 3; continue; }
      if (latex.startsWith("<=", i) || latex.startsWith(">=", i)) { push("op", latex.slice(i, i + 2)); i += 2; continue; }
      const unicode = { "−": "-", "·": "*", "×": "×", "÷": "/", "≤": "<=", "≥": ">=", "∞": "inf", "…": "...", "°": "deg", "~": "~" }[c];
      if (c === "π" || c === "θ") push("id", c === "π" ? "pi" : "theta");
      else push("op", unicode ?? c);
      i++;
      continue;
    }
    const name = /^\\([a-zA-Z]+|[^a-zA-Z])/.exec(latex.slice(i))?.[1];
    if (!name) throw new MathError("Unfinished formula");
    i += name.length + 1;
    if (IGNORED.has(name)) {
      if ((name === "left" || name === "right" || name === "mleft" || name === "mright") && latex[i] === ".") i++;
      continue;
    }
    if (name === "placeholder") {
      while (/\s/.test(latex[i] ?? "")) i++;
      if (latex[i] === "[") i = latex.indexOf("]", i) + 1 || latex.length;
      if (latex[i] === "{") group();
      push("op", "empty");
    }
    else if (["operatorname", "mathrm", "mathit", "mathbf", "text", "mathsf", "mathnormal", "textrm", "bm", "boldsymbol"].includes(name)) {
      if (latex[i] === "*") i++;
      while (/\s/.test(latex[i] ?? "")) i++;
      const raw = latex[i] === "{" ? group() : latex[i++] ?? "";
      const word = raw.replace(/\\[,;:! ]|\s/g, "").replaceAll("\\_", "_");
      if (word === "d" && name !== "mathit") push("d");
      else if (word === "") continue;
      else if (FUNCTIONS.has(FUNCTION_ALIASES[word] ?? word) || FUNCTION_ALIASES[word]) push("func", FUNCTION_ALIASES[word] ?? word);
      else if (name === "text" || name === "textrm") {
        if (["if", "for", "when", "and"].includes(word)) push("op", word === "and" ? "," : "if");
        else if (["otherwise", "else"].includes(word)) push("op", "else");
        else throw new MathError("Text");
      }
      else if (word.startsWith("\\") || word.length === 1) tokens.push(...tokenize(raw));
      else push("id", word);
    }
    else if (name === "differentialD") push("d");
    else if (name === "exponentialE") push("id", "e");
    else if (name === "imaginaryI") push("id", "i");
    else if (name === "top" || name === "intercal") push("id", "T");
    else if (SYMBOLS[name]) push("op", SYMBOLS[name]);
    else if (name === "gamma") push("id", "gamma");
    else if (FUNCTIONS.has(FUNCTION_ALIASES[name] ?? name) && name !== "sqrt") push("func", FUNCTION_ALIASES[name] ?? name);
    else if (GREEK.has(name)) push("id", { vartheta: "theta", varphi: "phi", varepsilon: "epsilon", varrho: "rho" }[name] ?? name);
    else push("cmd", name);
  }
  return tokens;
}

const BUILTIN_CONSTANTS = new Set(["pi", "e"]);
const COMPARISONS = new Set(["=", "<", ">", "<=", ">="]);

/**
 * Parses a formula. isFunction returns the names of the parameters of a function defined in the scene, and nothing for
 * other names: without it f(x) cannot be told from a product. Throws a MathError when the formula is unfinished or cannot be calculated.
 */
export function parse(latex, isFunction = () => null) {
  const tokens = tokenize(latex);
  let p = 0;
  /** Where a "d" ends the expression instead of being a variable. */
  let integrals = 0;
  let integralVariable = null;
  /** Whether the name of a function can stand for itself here, as in grad(f, p). */
  let takesFunction = false;
  let inAbs = 0;

  const peek = (offset = 0) => tokens[p + offset] ?? { k: "end" };
  const isOp = (v, offset = 0) => peek(offset).k === "op" && peek(offset).v === v;
  const isCmd = (v, offset = 0) => peek(offset).k === "cmd" && peek(offset).v === v;
  const take = (v) => isOp(v) && ++p > 0;
  const unfinished = () => new MathError("Unfinished formula");
  const expect = (v) => {
    if (!take(v)) throw peek().k === "end" || isOp("empty") ? unfinished() : new MathError(`"${v}" is missing`);
  };
  const isDifferential = () => {
    if (integrals === 0) return false;
    return (peek().k === "d" || peek().k === "id" && peek().v === "d") && peek(1).k === "id";
  };

  /** {...} or a single symbol, what LaTeX takes as an argument. */
  function argument(read = expression) {
    if (peek().k === "open") {
      p++;
      if (peek().k === "close") throw unfinished();
      const outer = inAbs;
      inAbs = 0;
      const result = read();
      inAbs = outer;
      if (peek().k !== "close") throw new MathError("Cannot read this formula");
      p++;
      return result;
    }
    const token = peek();
    if (token.k === "num") {  // \frac12 is 1/2
      const digits = String(token.v);
      if (digits.length > 1 && /^\d+$/.test(digits)) {
        token.v = Number(digits.slice(1));
        return { t: "num", v: Number(digits[0]) };
      }
    }
    return atom();
  }

  function subscript() {
    if (!take("_")) return "";
    let text = "";
    if (peek().k === "open") {
      p++;
      for (; peek().k !== "close"; p++) {
        if (peek().k === "end" || isOp("empty")) throw unfinished();
        if (peek().k !== "op") text += peek().v ?? "d";
        else if (isOp(",")) text += ",";
        else throw new MathError("A subscript is a name or a number");
      }
      p++;
    }
    else {
      if (peek().k === "end") throw unfinished();
      text = String(tokens[p++].v ?? "");
    }
    if (!text) throw unfinished();
    return "_" + text;
  }

  function name() {
    const base = tokens[p].k === "d" ? "d" : tokens[p].v;
    p++;
    return base + subscript();
  }

  function statement() {
    const first = expression();
    if (take("~")) return { t: "fit", a: first, b: expression() };
    if (first.t === "id" && isOp(",")) return several(first.n);
    return first;
  }

  /** U, S, V = svd(A): a name for each thing in a list. */
  function several(first) {
    const names = [first];
    while (take(",")) {
      const next = expression();
      const isLast = next.t === "cmp" && next.ops.length === 1 && next.ops[0] === "=" && next.items[0].t === "id";
      if (!isLast && next.t !== "id") throw new MathError("Write names before the equals sign: U, S, V = svd(A)");
      names.push(isLast ? next.items[0].n : next.n);
      if (isLast) return { t: "several", names, node: next.items[1] };
    }
    throw unfinished();
  }

  /** Comparisons, the loosest binding. */
  function expression() {
    const items = [sum()];
    const ops = [];
    while (peek().k === "op" && COMPARISONS.has(peek().v)) {
      ops.push(tokens[p++].v);
      items.push(sum());
    }
    return ops.length ? { t: "cmp", ops, items } : items[0];
  }

  function sum() {
    let a = product();
    for (;;) {
      if (take("+")) a = { t: "add", a, b: product() };
      else if (take("-")) a = { t: "sub", a, b: product() };
      else return a;
    }
  }

  function startsFactor() {
    const token = peek();
    if (isDifferential()) return false;
    if (["num", "id", "func", "d", "open"].includes(token.k)) return true;
    if (token.k === "cmd") return !["end", "\\"].includes(token.v);
    if (token.k !== "op") return false;
    if (token.v === "|" || token.v === "‖") return inAbs === 0;
    return ["(", "[", "{", "inf", "floor(", "ceil("].includes(token.v);
  }

  function product() {
    let a = isDifferential() && integralVariable === null ? { t: "num", v: 1 } : unary();
    for (;;) {
      if (take("*")) a = { t: "mul", a, b: unary(), isDot: true };
      else if (take("×")) a = { t: "cross", a, b: unary() };  // of numbers it is the same as the line above
      else if (take("⊙")) a = { t: "entrywise", a, b: unary() };
      else if (take("/")) a = { t: "div", a, b: unary() };
      else if (isDifferential()) {
        if (integralVariable !== null) return a;
        p++;
        integralVariable = name();
      }
      else if (startsFactor()) a = { t: "mul", a, b: power() };
      else return a;
    }
  }

  function unary() {
    if (take("-")) return { t: "neg", a: unary() };
    if (take("+")) return unary();
    return power();
  }

  function exponent() {
    if (peek().k === "open") return argument();
    if (take("-")) return { t: "neg", a: atom() };
    return argument();
  }

  function power() {
    return postfix(atom());
  }

  function postfix(value) {
    let a = value;
    for (;;) {
      if (take("^")) {
        a = { t: "pow", a, b: exponent() };
      }
      else if (take("!")) a = { t: "fact", a };
      else if (take("deg")) a = { t: "mul", a, b: { t: "num", v: Math.PI / 180, degree: true } };
      else if (isOp(".") && peek(1).k === "id" && ["x", "y", "z"].includes(peek(1).v)) {
        a = { t: "coord", a, i: "xyz".indexOf(peek(1).v) };
        p += 2;
      }
      else if (isOp("[") && a.t !== "num") {
        p++;
        const i = listItems();
        expect("]");
        a = { t: "index", a, i: i.length === 1 ? i[0] : { t: "list", items: i } };
      }
      else return a;
    }
  }

  function listItems() {
    const items = [];
    if (isOp("]")) return items;
    for (;;) {
      const a = expression();
      if (take("...")) {
        take(",");
        const b = expression();
        const previous = items.at(-1);
        // [1, 3...9]: the step is what the two numbers before the dots differ by
        if (previous && previous.t !== "range" && items.length === 1) items[0] = { t: "range", a: previous, next: a, b };
        else items.push({ t: "range", a, next: null, b });
      }
      else items.push(a);
      if (!take(",")) return items;
      if (take("...")) {  // [1, 2, ..., 9]
        take(",");
        const b = expression();
        const next = items.length > 1 ? items.pop() : null;
        items.push({ t: "range", a: items.pop(), next, b });
        if (!take(",")) return items;
      }
    }
  }

  function parenthesized() {  // after "("
    const outer = [inAbs, integrals];
    inAbs = 0;
    const items = [expression()];
    while (take(",")) items.push(expression());
    expect(")");
    [inAbs, integrals] = outer;
    return items;
  }

  /** Arguments of a function: (a, b), or what follows up to the next sign, as in "sin 2x". */
  function functionArguments() {
    if (take("(")) return parenthesized();
    if (peek().k === "open") return [argument()];
    if (take("-")) return [{ t: "neg", a: power() }];
    if (!startsFactor()) throw unfinished();
    let a = power();
    while (startsFactor() && peek().k !== "func" && !isOp("{")) a = { t: "mul", a, b: power() };
    return [a];
  }

  function functionCall(f) {
    if ((f === "kl" || f === "qr") && !isOp("(")) return { t: "mul", a: { t: "id", n: f[0] }, b: { t: "id", n: f[1] } };  // k times l
    let sub = null;
    let exp = null;
    if (take("_")) sub = argument();
    if (take("^")) exp = exponent();
    if (exp && !sub && take("_")) sub = argument();
    const outer = takesFunction;
    takesFunction = TAKES_FUNCTION.has(f);
    const args = functionArguments();
    takesFunction = outer;
    if (sub) {
      if (f !== "log") throw new MathError(`${f} has no subscript`);
      args.push(sub);
    }
    const inverse = exp && exp.t === "neg" && exp.a.t === "num" && exp.a.v === 1;
    if (inverse && FUNCTIONS.has("arc" + f)) return { t: "call", f: "arc" + f, args };
    if (inverse && FUNCTIONS.has("ar" + f)) return { t: "call", f: "ar" + f, args };
    const call = { t: "call", f, args };
    if (exp) return { t: "pow", a: call, b: exp };
    return call;
  }

  function cases() {  // after "\{": {condition: value, ..., otherwise}
    const branches = [];
    const outer = inAbs;
    inAbs = 0;
    do {
      const a = expression();
      if (take(":")) branches.push([a, expression()]);
      else if (a.t === "cmp") branches.push([a, null]);
      else branches.push([null, a]);
    } while (take(","));
    expect("}");
    inAbs = outer;
    return { t: "cases", branches };
  }

  function casesEnvironment() {  // after \begin{cases}
    const branches = [];
    while (!isCmd("end")) {
      const value = expression();
      let condition = null;
      take(",");
      if (take("&")) {
        while (take("if") || take(",")) { /* words around the condition */ }
        if (!take("else") && !isOp("\\\\") && !isCmd("\\") && !isCmd("end")) condition = expression();
      }
      branches.push([condition, value]);
      if (isCmd("\\")) p++;
      else if (!isCmd("end")) throw new MathError("Cannot read this formula");
    }
    p++;
    environmentName();
    return { t: "cases", branches };
  }

  function matrixEnvironment(environment) {  // after \begin{bmatrix}
    const rows = [[]];
    while (!isCmd("end")) {
      rows.at(-1).push(expression());
      if (take("&")) continue;
      if (isCmd("\\")) {
        p++;
        if (!isCmd("end")) rows.push([]);
      }
      else if (!isCmd("end")) throw peek().k === "end" || isOp("empty") ? unfinished() : new MathError("Cannot read this matrix");
    }
    p++;
    environmentName();
    if (rows[0].length === 0) throw unfinished();
    if (rows.some((row) => row.length !== rows[0].length)) throw new MathError("The rows of the matrix have different lengths");
    const matrix = { t: "matrix", rows };
    return environment.startsWith("vmatrix") ? { t: "call", f: "det", args: [matrix] } : matrix;
  }

  function environmentName() {
    let text = "";
    if (peek().k !== "open") throw new MathError("Cannot read this formula");
    for (p++; peek().k !== "close"; p++) {
      if (peek().k === "end") throw unfinished();
      text += peek().v ?? "d";
    }
    p++;
    return text;
  }

  /**
   * A derivative written as a fraction, at \frac: d/dx, d^2/dx^2, dy/dx, or with \partial and several variables. Returns the
   * variables to differentiate by, one for each time, and what is in the numerator besides d, if anything; moves behind it.
   * Null when it is another fraction.
   */
  function derivative() {
    const start = p;
    const otherwise = () => {
      p = start;
      return null;
    };
    const isD = () => peek().k === "d" || peek().k === "id" && peek().v === "d" || isCmd("partial");
    const order = () => {
      if (!take("^")) return 1;
      const n = argument();
      return n.t === "num" && Number.isInteger(n.v) && n.v > 0 && n.v < 5 ? n.v : NaN;
    };
    p++;
    if (peek().k !== "open" || (p++, !isD())) return otherwise();
    p++;
    const top = order();
    const body = p;
    for (let depth = 0; depth > 0 || peek().k !== "close"; p++) {
      if (peek().k === "end") return otherwise();
      if (peek().k === "open") depth++;
      if (peek().k === "close") depth--;
    }
    const hasBody = p > body;
    p++;
    if (peek().k !== "open") return otherwise();
    p++;
    const variables = [];
    while (peek().k !== "close") {
      if (!isD() || (p++, peek().k !== "id")) return otherwise();
      const v = name();
      const times = order();
      if (Number.isNaN(times)) return otherwise();
      variables.push(...Array(times).fill(v));
    }
    const end = ++p;
    if (variables.length !== top) return otherwise();
    if (!hasBody) return { variables, a: null };

    p = body;
    const single = peek().k === "id" ? name() : null;
    const params = single !== null && peek().k === "close" ? isFunction(single) : null;
    let a;
    if (params) {  // df/dx is the derivative of f(x)
      if (params.length > 1 && variables.some((v) => !params.includes(v))) throw new MathError(`${single} has no ${variables.find((v) => !params.includes(v))}`);
      a = { t: "call", f: single, args: params.length === 1 ? [{ t: "id", n: variables[0] }] : params.map((n) => ({ t: "id", n })) };
    }
    else {
      p = body;
      a = product();
      if (peek().k !== "close") throw new MathError("Cannot read this derivative");
    }
    p = end;
    return { variables, a };
  }

  function bigOperator(t) {
    let lo = null;
    let hi = null;
    for (let n = 0; n < 2; n++) {
      if (take("_")) lo = argument();
      else if (take("^")) hi = argument();
    }
    if (!lo || !hi) throw unfinished();
    if (lo.t !== "cmp" || lo.ops.length !== 1 || lo.ops[0] !== "=" || lo.items[0].t !== "id") throw new MathError("Write the first value as n=1");
    return { t, v: lo.items[0].n, lo: lo.items[1], hi, a: product() };
  }

  function integral() {
    let lo = null;
    let hi = null;
    for (let n = 0; n < 2; n++) {
      if (take("_")) lo = argument();
      else if (take("^")) hi = argument();
    }
    const outer = integralVariable;
    integralVariable = null;
    integrals++;
    const a = sum();
    integrals--;
    const v = integralVariable;
    integralVariable = outer;
    if (v === null) throw new MathError("The integral needs dx at the end");
    if (!lo || !hi) throw new MathError("An integral without limits has no value");
    return { t: "int", v, lo, hi, a };
  }

  function atom() {
    const token = peek();
    if (token.k === "num") { p++; return { t: "num", v: token.v }; }
    if (token.k === "open") return argument();
    if (token.k === "func") { p++; return functionCall(token.v); }
    if (token.k === "id" || token.k === "d") {
      const n = name();
      if (n === "Gamma" && take("(")) return { t: "call", f: "gamma", args: parenthesized() };
      if (isFunction(n)) {
        let order = 0;
        for (;;) {
          if (take("'")) order++;
          else if (isOp("^") && (isOp("'", 1) || peek(1).k === "open" && isOp("'", 2))) {
            p++;
            const braces = peek().k === "open";
            if (braces) p++;
            while (take("'")) order++;
            if (braces && peek().k !== "close") throw new MathError("Cannot read this formula");
            if (braces) p++;
          }
          else break;
        }
        const exp = isOp("^") ? (p++, exponent()) : null;
        if (takesFunction && !exp && !order && (isOp(",") || isOp(")"))) return { t: "fn", n };
        if (!take("(")) throw new MathError(`${n} is a function, write ${n}(...)`);
        const args = parenthesized();
        const call = order ? { t: "prime", f: n, order, args } : { t: "call", f: n, args };
        return exp ? { t: "pow", a: call, b: exp } : call;
      }
      return { t: "id", n };
    }
    if (token.k === "cmd") return command(token.v);
    if (token.k === "end" || isOp("empty")) throw unfinished();
    if (take("inf")) return { t: "num", v: Infinity };
    if (take("(")) {
      const items = parenthesized();
      return items.length === 1 ? items[0] : { t: "tuple", items };
    }
    if (take("[")) {
      const items = listItems();
      expect("]");
      return { t: "list", items };
    }
    if (take("{")) return cases();
    if (take("|")) {
      inAbs++;
      const a = expression();
      inAbs--;
      expect("|");
      return { t: "call", f: "abs", args: [a] };
    }
    if (take("‖")) {
      inAbs++;
      const a = expression();
      inAbs--;
      expect("‖");
      let kind = null;  // the 1, 2, ∞, F or * below
      if (take("_")) {
        const start = p;
        const braces = peek().k === "open" ? 1 : 0;
        const only = peek(braces);
        const isAlone = !braces || peek(2).k === "close";
        if (isAlone && (only.k === "id" && only.v === "F" || only.k === "op" && only.v === "*")) {
          p = start + (braces ? 3 : 1);
          kind = only.v;
        }
        else kind = argument();
      }
      return { t: "norm", a, kind };
    }
    if (take("×")) return { t: "id", n: "x" };  // typed as "xx" where only a letter makes sense: e^{-×^2}
    for (const f of ["floor", "ceil"]) {
      if (take(f + "(")) {
        const a = expression();
        expect(")" + f);
        return { t: "call", f, args: [a] };
      }
    }
    if (["+", "*", "⊙", "‖", "/", "=", "^", "_", ")", "]", "}", ",", "<", ">", "<=", ">=", "|", "&"].includes(token.v)) throw unfinished();
    throw new MathError(`Cannot calculate "${token.v}"`);
  }

  function command(c) {
    if (c === "frac" || c === "dfrac" || c === "tfrac" || c === "cfrac") {
      const d = derivative();
      if (d) {
        let a = d.a ?? product();
        for (let i = d.variables.length - 1; i >= 0;) {  // the last one first, the same ones at once
          const v = d.variables[i];
          let order = 0;
          while (i >= 0 && d.variables[i] === v) { order++; i--; }
          a = { t: "diff", v, order, a };
        }
        return a;
      }
      p++;
      const a = argument();
      return { t: "div", a, b: argument() };
    }
    p++;
    if (c === "sqrt") {
      if (take("[")) {
        const n = expression();
        expect("]");
        return { t: "root", a: argument(), n };
      }
      return { t: "call", f: "sqrt", args: [argument()] };
    }
    if (c === "nabla") {  // ∇f(p), or ∇f(1, 2)
      const n = name();
      if (!isFunction(n) || !take("(")) throw new MathError("Write ∇ before a function of another row, and the place: ∇f(p)");
      const place = parenthesized();
      return { t: "call", f: "grad", args: [{ t: "fn", n }, place.length === 1 ? place[0] : { t: "matrix", rows: place.map((item) => [item]) }] };
    }
    if (c === "binom" || c === "dbinom") return { t: "call", f: "nCr", args: [argument(), argument()] };
    if (c === "bar" || c === "overline") return { t: "call", f: "conj", args: [argument()] };
    if (c === "sum") return bigOperator("sum");
    if (c === "prod") return bigOperator("prod");
    if (c === "int") return integral();
    if (c === "begin") {
      const environment = environmentName();
      if (environment === "cases" || environment === "dcases") return casesEnvironment();
      if (/^[bpBv]?matrix\*?$/.test(environment)) return matrixEnvironment(environment);
    }
    throw new MathError(`Cannot calculate "\\${c}"`);
  }

  const result = statement();
  if (p < tokens.length) throw isOp("empty") ? unfinished() : new MathError("Cannot read this formula");
  return result;
}

/**
 * An integral whose dx was typed without leaving the exponent before, as in ∫e^{-x^2dx}, with the dx behind the exponent;
 * null for everything else.
 */
export function withLoweredDifferential(latex) {
  const found = /^(.*\\int.*\^\{.*[^{\\a-zA-Z(^_+\-]\s*|.*\\int.*\^\{(?:.*[^\\a-zA-Z])?[a-zA-Z])d([a-zA-Z])(\}+)$/.exec(latex);
  if (!found) return null;
  const [, before, v, braces] = found;
  // Every integral may have its own already.
  const count = (text, pattern) => text.match(pattern)?.length ?? 0;
  const letters = before.replace(/\\differentialD/g, "d").replace(/\\(?!int(?![a-zA-Z]))[a-zA-Z]+/g, " ").replace(/\\int/g, " ");
  if (count(letters, /d\s*[a-zA-Z]/g) >= count(before, /\\int(?![a-zA-Z])/g)) return null;
  return `${before}${braces}d${v}`;
}

/** The name and parameters if the formula defines a function, f(x, y) = ...; null otherwise. */
export function functionHeader(latex) {
  let tokens;
  try {
    tokens = tokenize(latex);
  }
  catch {
    return null;
  }
  let i = 0;
  const readName = () => {
    if (tokens[i]?.k !== "id" && tokens[i]?.k !== "d") return null;
    let n = tokens[i++].v ?? "d";
    if (tokens[i]?.k === "op" && tokens[i].v === "_") {
      i++;
      n += "_";
      if (tokens[i]?.k === "open") {
        for (i++; tokens[i] && tokens[i].k !== "close"; i++) n += tokens[i].v ?? "d";
        i++;
      }
      else n += tokens[i++]?.v ?? "";
    }
    return n;
  };
  const op = (v) => tokens[i]?.k === "op" && tokens[i].v === v && ++i > 0;
  const f = readName();
  if (!f || ["x", "y", "z", "r", "theta"].includes(f) || BUILTIN_CONSTANTS.has(f) || !op("(")) return null;
  const params = [];
  do {
    const n = readName();
    if (!n) return null;
    params.push(n);
  } while (op(","));
  return op(")") && op("=") ? { name: f, params } : null;
}

/** A matrix of rows × columns; cell(i, j) is what is in it, by default places to fill in. */
export function matrixLatex(rows, columns, cell = () => "#?") {
  const lines = Array.from({ length: rows }, (_, i) => Array.from({ length: columns }, (_, j) => cell(i, j)).join(" & "));
  return `\\begin{bmatrix}${lines.join("\\\\ ")}\\end{bmatrix}`;
}

/** Turns [[1, 2], [3, 4]] into a matrix that looks like one. */
export function withMatrices(latex) {
  const plain = latex.replace(/\\(?:left|mleft)\s*(?:\\lbrack|\[)|\\lbrack/g, "[").replace(/\\(?:right|mright)\s*(?:\\rbrack|\])|\\rbrack/g, "]");
  let found = false;
  const result = plain.replace(/(?<=\\[a-zA-Z]+\s*|^|[^\w})\]\s]\s*)\[\s*(\[[^[\]]*\](?:\s*,\s*\[[^[\]]*\])*)\s*\]/g, (all, inner) => {
    const rows = inner.slice(1, -1).split(/\]\s*,\s*\[/).map(splitCells);
    if (!rows.every((row) => row.length === rows[0].length && row.every((cell) => cell.trim() && !/\\[lc]?dots|\.\.\./.test(cell)))) return all;
    found = true;
    return matrixLatex(rows.length, rows[0].length, (i, j) => rows[i][j].trim());
  });
  return found ? result : latex;
}

/** Splits at the commas that are not inside of brackets. */
function splitCells(text) {
  const cells = [""];
  let depth = 0;
  for (const c of text) {
    if ("({".includes(c)) depth++;
    else if (")}".includes(c)) depth--;
    if (c === "," && depth === 0) cells.push("");
    else cells[cells.length - 1] += c;
  }
  return cells;
}

/** Functions that LaTeX has a command for; the others are written with \operatorname. */
const LATEX_FUNCTIONS = new Set(["det", "gcd", "arg", "min", "max", "sin", "cos", "tan", "cot", "sec", "csc", "sinh", "cosh", "tanh", "coth",
  "arcsin", "arccos", "arctan", "ln", "log", "exp", "dim", "ker"]);

/** The formula in LaTeX that everyone knows (amsmath, MathJax), without the formula editor's own commands. */
export const portableLatex = (latex) => latex
  .replace(/\\placeholder(\[[^\]]*\])?\{[^}]*\}/g, "\\square ")
  .replace(/\\operatorname\{\\mathrm\{(\w+)\}\}/g, "\\operatorname{$1}")
  .replace(/\\operatorname\{(\w+)\}\s*/g, (all, name) => LATEX_FUNCTIONS.has(name) ? `\\${name} ` : `\\operatorname{${name}}`)
  .replace(/(^|[{&(=+\-]|\\frac\{[^{}]*\}\{)?\s*\\differentialD\s*/g, (all, before) => before === undefined ? "\\,d" : `${before}d`)
  .replace(/\\exponentialE(?![a-zA-Z])\s*/g, "e").replace(/\\imaginaryI(?![a-zA-Z])\s*/g, "i")
  .replace(/\\mleft/g, "\\left").replace(/\\mright/g, "\\right")
  .replace(/\\lbrack\s*/g, "[").replace(/\\rbrack\s*/g, "]").replace(/\\(left|right)\\([lr])brace\s*/g, (all, side, b) => `\\${side}\\${b === "l" ? "{" : "}"}`)
  .replace(/\\degree(?![a-zA-Z])\s*/g, "^{\\circ}")
  .trim();
