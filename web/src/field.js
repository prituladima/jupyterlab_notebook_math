// Copyright (c) 2026 Dmytro Prytula
// SPDX-License-Identifier: MIT

// The field that a formula is typed in: MathLive, and how names and signs become what they mean while typing. The plugin with
// drawings, jetbrains_notebook_excalidraw, has the same file.
import { MathfieldElement } from "mathlive";
import { matrixLatex, withLoweredDifferential } from "./latex.js";

MathfieldElement.soundsDirectory = null;

/** What becomes a symbol or a function while typing, besides what MathLive knows: sqrt, int, sum, infinity, pi, sin, ... */
const NAMES = ["real", "imag", "conj", "det", "inv", "transpose", "trace", "rank", "rref", "eigenvalues", "identity", "dot", "cross", "norm", "segment",
  "relu", "sigmoid", "gelu", "silu", "softplus", "softmax", "logsumexp", "grad", "hessian", "jacobian", "iterate", "descent",
  "momentum", "adam", "path", "arrow", "svd", "singularvalues", "eigenvectors", "pinv", "cond", "qr", "cholesky", "lowrank",
  "heatmap", "randn", "gauss", "entropy", "crossentropy", "kl", "conv",
  "total", "mean", "median", "stdev", "var", "len", "sort", "distance", "midpoint", "round", "mod", "gcd", "lcm",
  "nCr", "nPr", "sign", "erf", "abs", "floor", "ceil", "arsinh", "arcosh", "artanh"];
const SHORTCUTS = {
  ...Object.fromEntries(NAMES.map((name) => [name, `\\operatorname{${name}}`])),
  partial: "\\partial", "*": "\\cdot", inf: "\\infty", integral: "\\int_{#?}^{#?}", cbrt: "\\sqrt[3]{#?}", nthroot: "\\sqrt[#?]{#?}",
  log: "\\log", "~": "\\sim", neq: "\\ne",
  length: "\\operatorname{len}", odot: "\\odot", nabla: "\\nabla", matrix: matrixLatex(2, 2), cases: "\\begin{cases}#? & #?\\\\ #? & #?\\end{cases}",
};

/** What typing some names makes of them, as a part of it is a name too, or an index. */
const BROKEN_NAMES = [[/\\log\\sum_\{\\exp\}\^\{\\placeholder\{\}\}$/, "\\operatorname{logsumexp}"],
  [/pseudo_\{?\\operatorname\{(\\mathrm\{)?inv\}+$/, "\\operatorname{pseudo\\_inv}"]];

/** Leaves a power or an index that is a whole number, or the T of a transposed matrix: x^2+1, a_1=3 and a_1^2 need no arrow key. */
function leaveScript(field) {
  const { model } = field._mathfield;  // not public, but the version of MathLive is fixed
  const atom = model.at(model.position);
  const { parent, parentBranch } = atom;
  if (parentBranch !== "superscript" && parentBranch !== "subscript") return;
  if (["mop", "operator", "extensible-symbol"].includes(parent.type) && parent.branch("superscript") && parent.branch("subscript")) return;  // limits
  const content = parent.branch(parentBranch).filter((other) => other.type !== "first");
  if (content.at(-1) === atom && /^([-−]?\d+|T)$/.test(content.map((other) => other.value ?? "?").join(""))) field.executeCommand("moveAfterParent");
}

/**
 * Leaves d/dx once the variable is there: what is typed next is what the derivative is taken of. With a function above, as
 * in df/dx, or a power, only a sign ends the fraction.
 */
function leaveDerivative(field, key) {
  const { model } = field._mathfield;
  const atom = model.at(model.position);
  const { parent, parentBranch } = atom;
  if (parent?.type !== "genfrac" || parentBranch !== "below") return;
  const text = (branch) => parent.branch(branch).filter((other) => other.type !== "first").map((other) => other.command === "\\differentialD" ? "d" : other.value ?? "?").join("");
  if (parent.branch("below").at(-1) !== atom) return;
  const [top, bottom] = [text("above"), text("below")];
  if (!/^([d∂].){1,3}$/u.test(bottom) || !/^[d∂]/u.test(top)) return;
  const isSign = "+-=*<>,)~".includes(key);
  if (isSign || /^[d∂]$/u.test(top) && /^[\p{L}\d(|[{\\]$/u.test(key)) field.executeCommand("moveAfterParent");
}

/** Up and down between the two limits of an integral or a sum. Returns whether the cursor is in one of them. */
export function moveBetweenLimits(field, key) {
  const { model } = field._mathfield;
  const { parent, parentBranch } = model.at(model.position);
  const from = key === "ArrowUp" ? "subscript" : "superscript";
  if (parentBranch !== from || !parent.branch(from === "subscript" ? "superscript" : "subscript")) return false;
  return field.executeCommand("moveToOpposite");
}

/**
 * int_0^1 and sum_n=1^9 can be typed as they are written in LaTeX, although the cursor is in the lower limit already: "_"
 * does nothing there, and then "^" goes to the upper one. After ∞ no power follows either; and what is typed after
 * the upper ∞ belongs behind the sign. Returns whether the key has done its work.
 */
function typeLimits(field, key) {
  const { model } = field._mathfield;
  const atom = model.at(model.position);
  const { parent, parentBranch } = atom;
  field.typedLetters = /^[a-z]$/i.test(key) ? (field.typedLetters ?? "") + key : "";
  if (parentBranch !== "superscript" && parentBranch !== "subscript" || !["mop", "operator", "extensible-symbol"].includes(parent.type)) return false;
  const content = parent.branch(parentBranch).filter((other) => other.type !== "first" && other.type !== "placeholder");
  const endsInfinite = content.at(-1) === atom && atom.command === "\\infty";
  if (parentBranch === "subscript") {
    if (key === "_" && content.length === 0) {
      field.limitsOf = parent;
      return true;
    }
    if (key !== "^" || content.length > 0 && field.limitsOf !== parent && !endsInfinite) return false;
    field.limitsOf = null;
    return field.executeCommand("moveToOpposite");
  }
  const isWord = ["infi", "infin", "infini", "infinit", "infinity"].some((begun) => field.typedLetters.endsWith(begun));  // inf is ∞ already
  if (endsInfinite && !isWord && /^[\p{L}\d(|[\\]$/u.test(key)) field.executeCommand("moveAfterParent");
  return false;
}

/**
 * The key "|": a pair of bars makes one for an absolute value by itself, and here the second one turns it into a norm, as
 * in ||v||. At the end of a norm the first bar waits for what comes next: another one closes the norm, and with
 * anything else it was ||x|-2|, an absolute value in another one. Returns whether the key has done its work.
 */
function typeBars(field, key) {
  const { model } = field._mathfield;
  const atom = model.at(model.position);
  const { parent } = atom;
  const isPair = (pair, bar) => pair?.type === "leftright" && pair.leftDelim === bar;
  const replace = (pair, latex, selectionMode) => {
    field.selection = { ranges: [[model.offsetOf(pair.leftSibling), model.offsetOf(pair)]] };
    field.insert(latex, { selectionMode, format: "latex" });
  };
  const ending = field.endingNorm;
  field.endingNorm = null;
  if (ending && ending === parent) {
    if (key === "|") return field.executeCommand("moveAfterParent");
    const inner = field.getValue(model.offsetOf(parent.firstChild), model.offsetOf(parent.lastChild));
    replace(parent, `\\left|\\left|${inner}\\right|\\right|`, "after");
    field.executeCommand("moveToPreviousChar");
    return false;
  }
  if (key !== "|") return false;
  const isEmpty = atom.type === "first";
  if (isPair(parent, "|") && isEmpty && parent.lastChild === atom) {
    replace(parent, "\\left\\Vert#?\\right\\Vert", "placeholder");
    return true;
  }
  if (!isPair(parent, "\\Vert") || isEmpty || parent.lastChild !== atom || atom.type === "placeholder") return false;
  field.endingNorm = parent;
  return true;
}

/** Whether the cursor is behind the T of a transposed matrix: what is typed next is multiplied with it, as in A^TA. */
function isAfterTransposed(field) {
  const { model } = field._mathfield;
  const atom = model.at(model.position);
  return atom.parentBranch === "superscript" && atom.value === "T" && atom.leftSibling?.type === "first" && atom.parent.lastChild === atom;
}

function isInIndex(field) {
  const { model } = field._mathfield;
  return model.at(model.position).parentBranch === "subscript";
}

/** Whether nothing but ends of exponents follows the cursor. */
function isTypingAtEnd(field) {
  const { model } = field._mathfield;
  for (let i = model.position + 1; i <= model.lastOffset; i++) if (model.at(i).type !== "subsup" && model.at(i).value) return false;
  return true;
}

/** A new field; its "input" events come after the corrections of correctTyping, which the owner calls. */
export function newField() {
  const field = new MathfieldElement();
  field.mathVirtualKeyboardPolicy = "manual";
  field.smartFence = true;
  field.smartSuperscript = false;
  field.popoverPolicy = "auto";
  field.environmentPopoverPolicy = "off";
  field.addEventListener("mount", () => {
    field.menuItems = [];
    // 5!= is a question; and dy has to stay two letters for dy/dx to become a fraction. And xx is x times x, not a times sign.
    const { "!=": _, "||": bars, dx, dy, dt, xx, ...shortcuts } = field.inlineShortcuts;
    field.inlineShortcuts = { ...shortcuts, ...SHORTCUTS };
  }, { once: true });
  return field;
}

/** Before a key is typed, in the capturing phase. Returns whether it has done its work already. */
export function typeKey(field, event) {
  if (event.key.length > 1 && event.key !== "Shift") field.endingNorm = null;
  if (event.key.length !== 1 || field.mode === "latex" || event.ctrlKey || event.metaKey || event.altKey) return false;
  if (typeBars(field, event.key) || typeLimits(field, event.key)) return true;
  if ("+-=*/<>,(~".includes(event.key) || event.key === "^" && isInIndex(field) || /^[\p{L}\d]$/u.test(event.key) && isAfterTransposed(field)) leaveScript(field);
  leaveDerivative(field, event.key);
  return false;
}

/** After something was typed. */
export function correctTyping(field) {
  for (const [typed, meant] of BROKEN_NAMES) {
    if (!typed.test(field.value)) continue;
    field.value = field.value.replace(typed, () => meant);
    field.position = field.lastOffset;
  }
  const lowered = isTypingAtEnd(field) ? withLoweredDifferential(field.value) : null;
  if (lowered) {
    field.value = lowered;
    field.position = field.lastOffset;
  }
}
