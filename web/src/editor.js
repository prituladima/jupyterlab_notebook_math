// Copyright (c) 2026 Dmytro Prytula
// SPDX-License-Identifier: MIT

// The open scene: first the choice between 2D, 3D and no graph, then the rows with formulas and the graph beside them.
import { MathfieldElement, convertLatexToMarkup } from "mathlive";
import { fromPlace, isLog, partOfPi, piLabel, readNumber, toPlace } from "./axes.js";
import { nameToLatex, plainName } from "./engine.js";
import { graphicsCard } from "./gpu3d.js";
import { Graph } from "./graph.js";
import { matrixLatex, withMatrices } from "./latex.js";
import { isSeeThrough, isSurface } from "./plot3d.js";
import { COLORS, documentLatex, evaluateScene, rangeOf, rowLatex, valueSuffix } from "./scene.js";

MathfieldElement.fontsDirectory = "/fonts";
MathfieldElement.soundsDirectory = null;

/** What becomes a symbol or a function while typing, besides what MathLive knows: sqrt, int, sum, infinity, pi, sin, ... */
const NAMES = ["real", "imag", "conj", "det", "inv", "transpose", "trace", "rank", "rref", "eigenvalues", "identity", "dot", "cross", "norm", "total", "mean", "median", "stdev", "var", "length", "sort", "distance", "midpoint", "round", "mod", "gcd", "lcm",
  "nCr", "nPr", "sign", "erf", "abs", "floor", "ceil", "arsinh", "arcosh", "artanh"];
const SHORTCUTS = {
  ...Object.fromEntries(NAMES.map((name) => [name, `\\operatorname{${name}}`])),
  partial: "\\partial", "*": "\\cdot", inf: "\\infty", integral: "\\int_{#?}^{#?}", cbrt: "\\sqrt[3]{#?}", nthroot: "\\sqrt[#?]{#?}",
  log: "\\log", "~": "\\sim", neq: "\\ne",
  matrix: matrixLatex(2, 2), cases: "\\begin{cases}#? & #?\\\\ #? & #?\\end{cases}",
};

/** Leaves a power or an index that is a whole number, or the T of a transposed matrix: x^2+1 and a_1=3 need no arrow key. */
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
function moveBetweenLimits(field, key) {
  const { model } = field._mathfield;
  const { parent, parentBranch } = model.at(model.position);
  const from = key === "ArrowUp" ? "subscript" : "superscript";
  if (parentBranch !== from || !parent.branch(from === "subscript" ? "superscript" : "subscript")) return false;
  return field.executeCommand("moveToOpposite");
}

function isInMatrix(field) {
  const { model } = field._mathfield;
  for (let atom = model.at(model.position); atom; atom = atom.parent) if (atom.type === "array") return true;
  return false;
}

const HELP = [
  ["sqrt", "\\sqrt{x}"], ["/", "\\frac{a}{b}"], ["^  _", "x^2\\;\\;a_1"], ["int", "\\int_a^b x\\,dx"], ["sum  prod", "\\sum\\;\\;\\prod"],
  ["inf", "\\infty"], ["pi  theta  alpha", "\\pi\\;\\;\\theta\\;\\;\\alpha"], ["nthroot", "\\sqrt[3]{x}"], ["| |", "\\left|x\\right|"],
  ["<=  >=", "\\le\\;\\;\\ge"], ["d/dx", "\\frac{d}{dx}x^2"], ["partial/partialx", "\\frac{\\partial}{\\partial x}"], ["cases", "\\begin{cases}a & x<0\\\\b & x\\ge0\\end{cases}"],
  ["[[1,2],[3,4]]", "\\begin{bmatrix}1&2\\\\3&4\\end{bmatrix}"], ["inv(A)", "\\text{inverse}"], ["transpose(A)", "\\text{rows} \\leftrightarrow \\text{columns}"], ["det  rank  rref", "\\det A"],
];
const EXAMPLES = {
  "2d": ["y=\\sin x", "x^2+y^2=9", "y<2x+1", "r=1+\\cos\\theta", "\\left(\\cos t,\\sin t\\right)", "y=x^2\\left\\{0<x<2\\right\\}", "a=1", "\\left[1...5\\right]", "y_1\\sim mx_1+b"],
  "3d": ["z=\\sin x\\cos y", "x^2+y^2+z^2=9", "\\left(\\cos t,\\sin t,t\\right)", "\\left(u,v,u^2\\right)", "\\left(1,2,3\\right)", "v=\\begin{bmatrix}1\\\\2\\\\3\\end{bmatrix}", "x^2+y^2+z^2\\le9", "0<z<4-x^2-y^2"],
  none: ["\\int_0^1x^2dx=", "f(x)=x^2+1", "f(3)=", "\\sqrt{2}=", "A=\\begin{bmatrix}1&2\\\\3&4\\end{bmatrix}", "\\operatorname{inv}\\left(A\\right)=", "\\frac{d}{dx}x^3"],
};

function el(tag, properties = {}, ...children) {
  const element = document.createElement(tag);
  for (const [name, value] of Object.entries(properties)) {
    if (name.startsWith("on")) element.addEventListener(name.slice(2), value);
    else if (name === "class") element.className = value;
    else if (name === "html") element.innerHTML = value;
    else if (name in element) element[name] = value;
    else element.setAttribute(name, value);
  }
  element.append(...children.filter((child) => child != null));
  return element;
}
const markup = (latex) => convertLatexToMarkup(latex);
/** For buttons: the focus stays in the formula. */
const keepFocus = (event) => event.preventDefault();

/** The letters and signs of the palette: what is shown, and what to type for it. */
const letters = (text) => text.split(" ").map((entry) => entry.split("="));
const PALETTE = [
  letters("α=alpha β=beta γ=gamma δ=delta ε=epsilon ζ=zeta η=eta θ=theta ι=iota κ=kappa λ=lambda μ=mu ν=nu ξ=xi π=pi ρ=rho σ=sigma τ=tau υ=upsilon φ=varphi χ=chi ψ=psi ω=omega"),
  letters("Γ=Gamma Δ=Delta Θ=Theta Λ=Lambda Ξ=Xi Π=Pi Σ=Sigma Υ=Upsilon Φ=Phi Ψ=Psi Ω=Omega"),
  letters("∂=partial ∇=nabla ∞=infty ℏ=hbar ℓ=ell ±=pm ≈=approx ≠=neq ≡=equiv ∝=propto ∈=in ∉=notin ⊂=subset ⊆=subseteq ∪=cup ∩=cap ∅=emptyset ∀=forall ∃=exists →=to ⇒=Rightarrow ⇔=Leftrightarrow ⊥=perp ∥=parallel ℕ=mathbb{N} ℤ=mathbb{Z} ℚ=mathbb{Q} ℝ=mathbb{R} ℂ=mathbb{C}"),
];
const DERIVATIVES = [["\\frac{d}{dx}", "\\frac{d}{dx}"], ["\\frac{\\partial}{\\partial x}", "\\frac{\\partial}{\\partial x}"],
  ["\\frac{d^2}{dx^2}", "\\frac{d^2}{dx^2}"], ["\\frac{\\partial f}{\\partial x}", "\\frac{\\partial f}{\\partial x}"]];

const ICONS = {
  "2d": '<svg viewBox="0 0 48 36"><path d="M6 30h36M10 33V4" class="axis"/><path d="M10 26C18 26 18 8 26 8s8 14 15 14"/></svg>',
  "3d": '<svg viewBox="0 0 48 36"><path d="M24 19V3M24 19 6 30M24 19l18 11" class="axis"/><path d="M9 22c6-12 24-12 30 0-7 7-23 7-30 0Z"/></svg>',
  none: '<svg viewBox="0 0 48 36"><path d="M8 20l4-2 5 12 6-25h18"/><path d="M28 14l9 12M37 14l-9 12"/></svg>',
};
/** A cube with the side marked that the button shows. */
const cubeIcon = (side) => `<svg viewBox="0 0 20 20"><path d="${side}" class="side"/><path d="M10 2 17 6V14L10 18 3 14V6ZM3 6 10 10 17 6M10 10V18"/></svg>`;
const TOP_ICON = cubeIcon("M10 2 17 6 10 10 3 6Z");
const SIDE_ICON = cubeIcon("M3 6 10 10V18L3 14Z");
const MODES = [["2d", "2D"], ["3d", "3D"], ["none", "No graph"]];

export class Editor {
  /**
   * @param onChange (scene) the content was edited
   * @param onHeight (pixels) the height the editor needs, null when it fills what it gets
   * @param onDone   () the user finished with the keyboard
   * @param onCopy   (text) puts text on the clipboard
   * @param options  {gpu}: settings of the user and not of the scene; gpu is undefined until the user has chosen
   * @param onOption (name, value) an option was changed
   */
  constructor(root, scene, { onChange, onHeight, onDone, onCopy, options, onOption }) {
    this.root = root;
    this.scene = scene;
    Object.assign(this, { onChange, onHeight, onDone, onCopy, options, onOption });
    this.rows = [];
    this.selected = -1;
    this.past = [];
    this.future = [];
    this.current = JSON.stringify(scene);
    this.keys = (event) => this.keydown(event);
    window.addEventListener("keydown", this.keys, true);
    this.outside = (event) => { if (this.popup && !this.popup.contains(event.target) && !event.target.closest?.(".opens")) this.closePopup(); };
    window.addEventListener("pointerdown", this.outside, true);
    this.sizes = new ResizeObserver(() => this.reportHeight());
    this.build();
  }

  dispose() {
    this.stopAll();
    this.graph?.dispose();
    this.sizes.disconnect();
    window.removeEventListener("keydown", this.keys, true);
    window.removeEventListener("pointerdown", this.outside, true);
    clearTimeout(this.toastTimer);
    this.root.replaceChildren();
  }

  // ---- changes -----------------------------------------------------------------------------------------

  /**
   * Every change of the scene ends here. Changes of the same group that quickly follow each other, such as typing in one
   * formula, are one step to undo. Moving the graph (step: false) is not a step.
   */
  changed({ step = true, group = null } = {}) {
    const now = JSON.stringify(this.scene);
    if (now === this.current) return;
    if (step) {
      if (group === null || group !== this.lastGroup || Date.now() - this.lastStep > 600) {
        this.past.push(this.current);
        if (this.past.length > 200) this.past.shift();
        this.future = [];
      }
      this.lastGroup = group;
      this.lastStep = Date.now();
    }
    this.current = now;
    this.onChange(this.scene);
  }

  travel(from, to) {
    this.flush();
    if (from.length === 0) return;
    to.push(this.current);
    this.current = from.pop();
    this.lastGroup = null;
    const selected = this.selected;
    this.scene = JSON.parse(this.current);
    this.build();
    if (this.rows.length) this.focusRow(Math.max(0, Math.min(selected, this.rows.length - 1)));
    this.onChange(this.scene);
  }

  keydown(event) {
    const control = event.ctrlKey || event.metaKey;
    const key = event.key.toLowerCase();
    if (control && !event.altKey && (key === "z" || key === "y")) {
      event.preventDefault();
      event.stopImmediatePropagation();
      if (key === "y" || event.shiftKey) this.travel(this.future, this.past);
      else this.travel(this.past, this.future);
    }
    else if (event.key === "Enter" && (control || event.shiftKey)) {
      event.preventDefault();
      event.stopImmediatePropagation();
      this.onDone();
    }
    else if (event.key === "Escape" && this.popup) {
      event.stopImmediatePropagation();
      this.closePopup();
    }
    else if (!this.scene.mode && !control && !event.altKey) {
      const mode = { 2: "2d", 3: "3d", 0: "none", n: "none" }[key];
      if (mode) {
        event.preventDefault();
        this.choose(mode);
      }
    }
  }

  choose(mode) {
    this.stopAll();
    this.flush();
    this.scene.mode = mode;
    if (this.scene.rows.length === 0) this.scene.rows.push(this.newRow());
    this.build();
    this.changed();
    this.focusRow(Math.max(0, this.selected));
  }

  newRow() {
    const used = this.scene.rows.filter((row) => row.type === "math").map((row) => row.color);
    const color = COLORS.find((c) => !used.includes(c)) ?? COLORS[used.length % COLORS.length];
    return { type: "math", latex: "", color };
  }

  insertRow(at, row) {
    this.addRows(at, [row]);
    this.focusRow(at);
    this.changed();
  }

  /** Leaves the other rows alone: making a formula field takes so long that the next key would be lost. */
  addRows(at, rows) {
    this.scene.rows.splice(at, 0, ...rows);
    const views = rows.map((row) => this.rowView(row));
    const before = this.rows[at]?.element ?? null;
    this.rows.splice(at, 0, ...views);
    for (const view of views) this.list.insertBefore(view.element, before);
    for (const view of views) view.resize?.();
    if (this.selected >= at) this.selected += rows.length;
    this.refresh();
  }

  removeRow(at, focus = Math.max(0, at - 1)) {
    this.scene.rows.splice(at, 1);
    const [view] = this.rows.splice(at, 1);
    view.stop();
    if (this.rows.length === 0) this.addRows(0, [this.newRow()]);
    this.selected = Math.min(focus, this.rows.length - 1);
    this.focusRow(this.selected);  // before the row goes, so that the focus never leaves the page
    view.element.remove();
    this.refresh();
    this.changed();
  }

  focusRow(at) {
    const field = this.rows[at]?.field;
    if (!field) return;
    if (field instanceof MathfieldElement) {
      this.focusInput(field);
      field.executeCommand("moveToMathfieldEnd");
    }
    else field.focus();
    field.scrollIntoView({ block: "nearest" });
  }

  focusInput(field) {
    // field.focus() takes 60 ms, in which keys would still go to the formula before.
    (field.shadowRoot.querySelector("[part=keyboard-sink]") ?? field).focus({ preventScroll: true });
  }

  // ---- layout ------------------------------------------------------------------------------------------

  build() {
    this.stopAll();
    this.closePopup();
    this.graph?.dispose();
    this.graph = null;
    this.rows = [];
    const { mode } = this.scene;
    this.root.replaceChildren();
    this.sizes.disconnect();
    if (!mode) {
      this.chooser = el("div", { class: "chooser" }, ...MODES.map(([id, name]) =>
        el("button", { class: "choice", "data-mode": id, onclick: () => this.choose(id) }, el("span", { class: "icon", html: ICONS[id] }), name)));
      this.root.append(this.chooser);
      this.sizes.observe(this.chooser);
      this.reportHeight();
      return;
    }
    const button = (text, title, onclick, className = "") => el("button", { class: className, title, onclick, onpointerdown: keepFocus }, text);
    this.bar = el("div", { class: "bar" },
      el("span", { class: "modes" }, ...MODES.map(([id, name]) => button(name, "", () => { if (id !== this.scene.mode) this.choose(id); }, id === mode ? "on" : ""))),
      button("+ Formula", "Add a formula (Enter)", () => this.insertRow(this.selected >= 0 ? this.selected + 1 : this.scene.rows.length, this.newRow())),
      button("+ Text", "Add a line of text", () => this.insertRow(this.selected >= 0 ? this.selected + 1 : this.scene.rows.length, { type: "note", text: "" })),
      button("▦ Matrix", "Insert a matrix", (event) => this.pickMatrix(event.currentTarget), "opens"),
      button("α Letter", "Greek letters and signs", (event) => this.pickLetter(event.currentTarget), "opens"),
      el("span", { class: "space" }),
      button("Export", "Copy everything as LaTeX", (event) => this.copy(documentLatex(this.scene, this.results), event.currentTarget)),
      mode === "none" ? button("⚙", "Settings: radians or degrees, complex numbers", () => this.toggleSettings(), "opens") : null,
      button("?", "What to type", (event) => this.toggleHelp(event.currentTarget), "opens"));
    this.list = el("div", { class: "rows" });
    this.side = el("div", { class: "side" }, this.bar, this.list);
    this.layout = el("div", { class: `editor ${mode === "none" ? "plain" : "split"}` }, this.side);
    this.root.append(this.layout);
    if (mode !== "none") {
      const area = el("div", { class: "graph" });
      this.layout.append(area);
      this.graph = new Graph(area, {
        onView: (view) => {
          if (this.scene.mode === "3d") {
            this.scene.view3 = view;
            this.showSide();
          }
          else this.scene.view = { ...view, aspect: this.graph.height / this.graph.width };
          this.changed({ step: false });
        },
        onPoint: (item, plot, place, drag) => this.dragPoint(item.row, plot, place, drag),
        onSelect: (row) => this.select(row),
        useGpu: () => this.usesGpu(),
      });
      if (mode === "3d") {
        const look = (fromTop, html, title) => el("button", { title, html, onpointerdown: keepFocus, onclick: () => {
          this.graph.lookFromTop(fromTop);
          this.showSide();
        } });
        this.views = el("div", { class: "views" }, look(true, TOP_ICON, "View from the top"), look(false, SIDE_ICON, "Back to the last view that was not from the top"));
        area.append(this.views);
      }
      area.append(el("div", { class: "tools" },
        button("⚙", "Settings: ranges and kinds of the axes, the grid, radians or degrees, complex numbers", () => this.toggleSettings(), "opens"),
        button("+", "Zoom in", () => this.graph.zoom(0.5)), button("−", "Zoom out", () => this.graph.zoom(2)),
        button("⌂", "Back to the first view", () => this.graph.home())));
    }
    this.rebuildRows();
    if (mode === "3d") this.showSide();
    this.sizes.observe(this.list);
    this.reportHeight();
  }

  reportHeight() {
    const { mode } = this.scene;
    if (!mode) this.onHeight(this.chooser.offsetHeight);
    else if (mode === "none") this.onHeight(Math.max(this.bar.offsetHeight + this.list.scrollHeight + 8, this.popup ? this.popup.offsetTop + this.popup.offsetHeight + 16 : 0));
    else this.onHeight(null);
  }

  rebuildRows() {
    this.stopAll();
    this.rows = this.scene.rows.map((row) => this.rowView(row));
    this.list.replaceChildren(...this.rows.map((view) => view.element));
    for (const view of this.rows) view.resize?.();
    this.refresh();
  }

  rowView(row) {
    return row.type === "note" ? this.noteRow(row) : this.mathRow(row);
  }

  indexOf(view) {
    return this.rows.indexOf(view);
  }

  /** Takes over what was typed just now: the fields report it a moment later. */
  flush() {
    for (const view of this.rows) view.edited?.();
  }

  /** Called when the user leaves a row. */
  tidy(view) {
    if (!view?.dot) return;
    view.edited();
    const latex = withMatrices(view.row.latex);
    if (latex === view.row.latex) return;
    view.row.latex = latex;
    view.field.setValue(latex, { silenceNotifications: true });
    this.changed({ group: view.row });
  }

  rowElement(view, ...children) {
    view.element = el("div", { class: "row" }, ...children,
      view.field instanceof MathfieldElement ? el("button", { class: "remove copy", title: "Copy this formula as LaTeX", tabIndex: -1, onpointerdown: keepFocus, onclick: (event) => {
        this.flush();
        const at = this.indexOf(view);
        this.copy(rowLatex(this.scene.rows[at], this.results[at]), event.currentTarget);
      } }, "⧉") : null,
      el("button", { class: "remove", title: "Delete", tabIndex: -1, onpointerdown: keepFocus, onclick: () => this.removeRow(this.indexOf(view), this.indexOf(view)) }, "×"));
    view.element.addEventListener("focusin", () => this.select(this.indexOf(view)));
    return view;
  }

  select(at) {
    if (at === this.selected) return;
    this.tidy(this.rows[this.selected]);
    this.selected = at;
    this.refresh();
  }

  noteRow(row) {
    const view = { stop() {} };
    const resize = () => {
      field.style.height = "0";
      field.style.height = `${field.scrollHeight}px`;
    };
    const field = el("textarea", { class: "note", value: row.text, rows: 1, placeholder: "Text", spellcheck: false });
    field.addEventListener("input", () => {
      row.text = field.value;
      resize();
      this.changed({ group: row });
    });
    field.addEventListener("keydown", (event) => {
      const at = this.indexOf(view);
      if (event.key === "Backspace" && field.value === "") { event.preventDefault(); this.removeRow(at); }
      else if (event.key === "ArrowUp" && field.selectionStart === 0 && at > 0) { event.preventDefault(); this.focusRow(at - 1); }
      else if (event.key === "ArrowDown" && field.selectionEnd === field.value.length && at + 1 < this.rows.length) { event.preventDefault(); this.focusRow(at + 1); }
    });
    view.field = field;
    view.resize = resize;
    return this.rowElement(view, this.scene.mode === "none" ? null : el("span", { class: "dot empty" }), el("div", { class: "main" }, field));
  }

  mathRow(row) {
    const view = {};
    const field = new MathfieldElement();
    field.mathVirtualKeyboardPolicy = "manual";
    field.smartFence = true;
    field.smartSuperscript = false;
    field.popoverPolicy = "auto";
    field.environmentPopoverPolicy = "off";
    view.field = field;
    view.value = el("div", { class: "value" });
    view.error = el("div", { class: "error" });
    view.missing = el("div", { class: "missing" });
    view.extra = el("div", { class: "extra" });
    view.dot = el("button", {
      class: "dot", tabIndex: -1, title: "Click: show or hide. Right click: colour and transparency", onpointerdown: keepFocus,
      onclick: () => { row.hidden = !row.hidden; this.refresh(); this.changed(); },
      oncontextmenu: (event) => { event.preventDefault(); this.chooseColor(view, row); },
    });
    this.rowElement(view, this.scene.mode === "none" ? null : view.dot, el("div", { class: "main" }, el("div", { class: "formula" }, field, view.value), view.extra, view.missing, view.error));

    view.edited = () => {
      if (field.value === row.latex) return;
      row.latex = field.value;
      if (!/^[^=]*=/.test(row.latex)) {
        delete row.slider;
        delete row.fixed;
      }
      view.stop();
      this.refresh();
      this.changed({ group: row });
    };
    field.addEventListener("input", view.edited);
    field.addEventListener("keydown", (event) => {
      const at = this.indexOf(view);
      if (field.mode === "latex" || event.ctrlKey || event.metaKey || event.altKey) return;
      if (event.key === "Enter") {
        event.preventDefault();
        event.stopPropagation();
        this.insertRow(at + 1, this.newRow());
      }
      else if (event.key === "Backspace" && field.value === "" && this.rows.length > 1) {
        event.preventDefault();
        event.stopPropagation();
        this.removeRow(at);
      }
      else if ((event.key === "ArrowUp" || event.key === "ArrowDown") && !event.shiftKey && moveBetweenLimits(field, event.key)) {
        event.preventDefault();
        event.stopPropagation();
      }
      else if (event.key.length === 1) {
        if ("+-=*/<>,(~".includes(event.key)) leaveScript(field);
        leaveDerivative(field, event.key);
      }
    }, true);
    field.addEventListener("move-out", (event) => {
      const at = this.indexOf(view);
      const { direction } = event.detail;
      event.preventDefault();
      const to = direction === "upward" ? at - 1 : direction === "downward" ? at + 1 : -1;
      if (this.rows[to]) this.focusRow(to);
    });
    field.addEventListener("mount", () => {
      field.menuItems = [];
      // 5!= is a question; and dy has to stay two letters for dy/dx to become a fraction.
      const { "!=": _, dx, dy, dt, ...shortcuts } = field.inlineShortcuts;
      field.inlineShortcuts = { ...shortcuts, ...SHORTCUTS };
    }, { once: true });
    field.value = row.latex;
    view.stop = () => {
      cancelAnimationFrame(view.playing);
      view.playing = 0;
      view.playButton?.replaceChildren("▶");
    };
    view.row = row;
    return view;
  }

  stopAll() {
    for (const view of this.rows) view.stop();
  }

  // ---- results -----------------------------------------------------------------------------------------

  /** Recalculates everything: rows depend on each other. */
  refresh() {
    if (!this.scene.mode) return;
    const { results, items } = evaluateScene(this.scene, this.selected);
    this.results = results;
    this.rows.forEach((view, i) => {
      view.element.classList.toggle("selected", i === this.selected);
      if (!view.dot) return;
      const result = results[i];
      const { row } = view;
      const drawn = result.plots.length > 0;
      view.dot.classList.toggle("empty", !drawn);
      view.dot.classList.toggle("off", !!row.hidden);
      view.dot.style.setProperty("--color", row.color);
      this.setHtml(view, view.value, result.value ? markup(valueSuffix(row, result)) : "");
      const typing = i === this.selected && result.error === "Unfinished formula";
      this.showError(view, typing ? null : result.error);
      this.showMissing(view, result, i === this.selected);
      this.showExtra(view, result, i === this.selected);
    });
    this.graph?.show(this.scene, items);
    this.reportHeight();
  }

  setHtml(view, element, html) {
    if (element.shown === html) return;
    element.shown = html;
    element.innerHTML = html;
  }

  showError(view, error) {
    const text = error ?? "";
    if (view.error.shown === text) return;
    view.error.shown = text;
    view.error.replaceChildren(...text ? [text] : []);
  }

  chip(text, onclick, title = "") {
    return el("button", { class: "chip", title, onpointerdown: keepFocus, onclick }, text);
  }

  /** Offers to add the names that have no value yet. Without a graph only while the formula is being written. */
  showMissing(view, result, selected) {
    const names = (this.scene.mode !== "none" || selected ? result.missing ?? [] : []).slice(0, 6);
    const key = `${names} ${this.scene.complex}`;
    if (names.length) this.showError(view, null);
    if (view.missing.shown === key) return;
    view.missing.shown = key;
    view.missing.replaceChildren();
    if (!names.length) return;
    const group = (text, title, add) => el("span", { class: "offer" }, text, ...names.map((name) => this.chip(plainName(name), () => add([name]), title)),
      names.length > 1 ? this.chip("all", () => add(names), title) : null);
    view.missing.append(
      group("add slider:", "A number with a slider", (added) => this.addNames(view, added, (name) => ({ latex: `${name}=1`, slider: { min: -10, max: 10 } }))),
      group("add value:", "A number, a matrix, a point, a list or a formula", (added) => this.addNames(view, added, (name) => ({ latex: `${name}=`, fixed: true }))));
    if (names.includes("i") && !this.scene.complex) view.missing.append(this.chip("i = √−1", () => this.set("complex", true), "Switch on complex numbers"));
  }

  addNames(view, names, make) {
    const isFor = (row, name) => row.type === "math" && new RegExp(`^\\s*${nameToLatex(name).replace(/[\\{}]/g, "\\$&")}\\s*=\\s*$`).test(row.latex);
    const rows = [];
    for (const name of names) {
      const row = { ...this.newRow(), ...make(nameToLatex(name)) };
      const begun = this.scene.rows.findIndex((other) => isFor(other, name));  // "a =" is there already, but empty
      if (begun < 0) rows.push(row);
      else if (!row.fixed) this.removeRow(begun), rows.push(row);
      else return this.focusRow(begun);
    }
    const at = this.indexOf(view) + 1;
    this.addRows(at, rows);
    this.changed();
    this.focusRow(rows[0].fixed ? at : at - 1);
  }

  set(name, value) {
    this.scene[name] = value;
    for (const view of this.rows) if (view.extra) view.extra.shown = null;
    this.refresh();
    this.changed();
  }

  /** What belongs to a row besides its formula: a slider, the range of t in a curve, or the tools for a matrix. */
  showExtra(view, result, selected) {
    const { row } = view;
    const hasSlider = result.slider !== undefined && (this.scene.mode !== "none" || row.slider);
    const kind = hasSlider ? `slider ${result.name}`
      : result.ranges ? `ranges ${result.ranges}`
      : selected && /\\begin\{.?matrix/.test(row.latex) ? "matrix"
      : selected && row.fixed && /=\s*$/.test(row.latex) ? "empty"
      : selected && result.name && result.simple && /=\s*-?[\d.]+\s*$/.test(row.latex) ? "number" : "";
    if (view.extra.shown !== kind) {
      view.extra.shown = kind;
      view.extra.replaceChildren();
      view.slider = null;
      if (hasSlider) this.addSlider(view, row);
      else if (result.ranges) this.addRanges(view, row, result.ranges);
      else if (kind === "matrix") {
        const tool = (text, command, title) => this.chip(text, () => this.matrixCommand(view, command), title);
        view.extra.append(el("div", { class: "offer" }, tool("+ row", "addRowAfter", "Add a row below the cursor"), tool("+ column", "addColumnAfter", "Add a column to the right of the cursor"),
          tool("− row", "removeRow", "Delete the row of the cursor"), tool("− column", "removeColumn", "Delete the column of the cursor")));
      }
      else if (kind === "empty") view.extra.append(el("div", { class: "offer" }, "a number, (1, 2), [1, 2, 3], or a ", el("button", { class: "chip opens", onpointerdown: keepFocus, onclick: (event) => this.pickMatrix(event.currentTarget) }, "▦ matrix")));
      else if (kind === "number") view.extra.append(el("div", { class: "offer" }, this.chip("add slider", () => {
        delete row.fixed;
        row.slider = this.sliderRange(row, Number(row.latex.split("=")[1]));
        this.refresh();
        this.changed();
      })));
    }
    if (view.slider && !view.slider.held) {
      const { min, max, step } = this.sliderRange(row, result.slider);
      Object.assign(view.slider, { min, max, step: step || (max - min) / 1000 });
      view.slider.value = result.slider;
    }
  }

  addRanges(view, row, names) {
    for (const name of names) {
      const [min, max] = rangeOf(row, name, this.scene);
      const set = (index) => (v) => {
        const range = [...rangeOf(row, name, this.scene)];
        range[index] = v;
        row.ranges = { ...row.ranges, [name]: range };
        this.refresh();
        this.changed();
      };
      view.extra.append(el("div", { class: "range" }, this.numberInput(min, set(0)), ` ≤ ${plainName(name)} ≤ `, this.numberInput(max, set(1))));
    }
  }

  matrixCommand(view, command) {
    const { field } = view;
    if (!isInMatrix(field)) {  // the cursor is beside the matrix
      for (let at = field.lastOffset; at >= 0; at--) {
        field.position = at;
        if (isInMatrix(field)) break;
      }
    }
    field.executeCommand(command);
    this.focusInput(field);
  }

  copy(text, button) {
    if (!text) return;
    this.onCopy(text);
    clearTimeout(this.toastTimer);
    this.toast?.remove();
    this.toast = el("div", { class: "toast" }, "LaTeX copied");
    this.layout.append(this.toast);
    const place = button.getBoundingClientRect();
    this.toast.style.left = `${Math.max(4, Math.min(place.left, this.layout.offsetWidth - this.toast.offsetWidth - 8))}px`;
    this.toast.style.top = `${Math.min(place.bottom + 4, this.layout.offsetHeight - this.toast.offsetHeight - 2)}px`;
    this.toastTimer = setTimeout(() => this.toast.remove(), 1500);
  }

  /** The row to insert something into; a new one if none is selected. */
  currentRow() {
    if (!this.rows[this.selected]) this.insertRow(this.rows.length, this.newRow());
    return this.rows[this.selected] ?? this.rows.at(-1);
  }

  /** The Greek alphabet and signs; stays open, to take several. */
  pickLetter(button) {
    const insert = (latex, sign) => {
      const view = this.currentRow();
      if (view.dot) {
        this.focusInput(view.field);
        view.field.insert(latex, { selectionMode: "after" });
        view.edited();
      }
      else {
        view.field.focus();
        view.field.setRangeText(sign, view.field.selectionStart, view.field.selectionEnd, "end");
        view.field.dispatchEvent(new Event("input"));
      }
    };
    const groups = PALETTE.map((group) => el("div", { class: "letters" }, ...group.map(([sign, name]) =>
      el("button", { title: name.replace(/mathbb\{(.)\}/, "$1$1"), onpointerdown: keepFocus, onclick: () => insert(`\\${name}`, sign) }, sign))));
    const derivatives = el("div", { class: "letters wide" }, ...DERIVATIVES.map(([shown, latex]) =>
      el("button", { html: markup(latex), onpointerdown: keepFocus, onclick: () => { if (this.currentRow().dot) insert(shown, ""); } })));
    if (this.openPopup("palette", ...groups, derivatives)) this.placePopup(button);
  }

  /** A grid to choose the size of a matrix, which then appears at the cursor. */
  pickMatrix(button) {
    const at = this.selected;
    const size = 6;
    const text = el("div", { class: "size" }, "Matrix");
    const cells = Array.from({ length: size * size }, (_, k) => el("button", {
      onpointerdown: keepFocus,
      onpointerenter: () => {
        const [i, j] = [Math.floor(k / size), k % size];
        text.textContent = `${i + 1} × ${j + 1}`;
        cells.forEach((cell, n) => cell.classList.toggle("on", Math.floor(n / size) <= i && n % size <= j));
      },
      onclick: () => {
        this.closePopup();
        let view = this.rows[at];
        if (!view?.dot) {
          this.insertRow(this.rows.length, this.newRow());
          view = this.rows.at(-1);
        }
        this.focusInput(view.field);
        view.field.insert(matrixLatex(Math.floor(k / size) + 1, k % size + 1), { selectionMode: "placeholder", insertionMode: "insertAfter" });
        view.field.dispatchEvent(new Event("input"));
      },
    }));
    if (!this.openPopup("sizes", text, el("div", { class: "cells" }, ...cells))) return;
    this.placePopup(button);
  }

  sliderRange(row, value) {
    const { min = Math.min(-10, value), max = Math.max(10, value), step = 0 } = row.slider ?? {};
    return { min: Math.min(min, value), max: Math.max(max, value), step };
  }

  /** A small field for a number, see readNumber. With a placeholder it can be empty, then the number is undefined. */
  numberInput(value, onInput, placeholder = "") {
    const show = (v) => v === undefined ? "" : partOfPi(v) ? piLabel(...partOfPi(v)) : String(Number(v.toPrecision(8)));
    const input = el("input", { class: "number", value: show(value), size: 4, spellcheck: false, placeholder });
    input.addEventListener("change", () => {
      const v = placeholder && !input.value.trim() ? undefined : readNumber(input.value);
      if (v === undefined || Number.isFinite(v)) {
        value = v;
        onInput(v);
      }
      input.value = show(value);
    });
    input.addEventListener("keydown", (event) => { if (event.key === "Enter") input.blur(); });
    return input;
  }

  addSlider(view, row) {
    const value = () => this.results[this.indexOf(view)].slider;
    const setLimit = (name) => (v) => {
      row.slider = { ...this.sliderRange(row, value()), [name]: v };
      this.refresh();
      this.changed();
    };
    const { min, max } = this.sliderRange(row, value());
    const slider = el("input", { type: "range", tabIndex: -1 });
    slider.addEventListener("input", () => {
      view.stop();
      this.setNumber(view, Number(slider.value));
      this.changed({ group: slider });
    });
    slider.addEventListener("pointerdown", () => { slider.held = true; });
    slider.addEventListener("pointerup", () => { slider.held = false; });
    view.slider = slider;
    view.playButton = el("button", { class: "play", title: "Play", tabIndex: -1, onpointerdown: keepFocus, onclick: () => this.play(view) }, "▶");
    view.extra.append(el("div", { class: "slider" }, view.playButton, this.numberInput(min, setLimit("min")), slider, this.numberInput(max, setLimit("max")),
      el("button", { class: "play", title: "Keep the value without the slider", tabIndex: -1, onpointerdown: keepFocus, onclick: () => {
        view.stop();
        row.fixed = true;
        delete row.slider;
        this.refresh();
        this.changed();
      } }, "×")));
  }

  /** Changes the number in "a = 1" or "P = ...". */
  setNumber(view, v) {
    const { row } = view;
    const { min, max } = this.sliderRange(row, v);
    const digits = Math.max(0, 2 - Math.floor(Math.log10(max - min)) + 1);
    this.setRight(view, String(Number(v.toFixed(Math.min(15, digits)))));
  }

  setRight(view, latex) {
    const { row, field } = view;
    const equals = row.latex.indexOf("=");
    row.latex = row.latex.slice(0, equals + 1) + latex;
    field.setValue(row.latex, { silenceNotifications: true });
    this.refresh();
  }

  play(view) {
    if (view.playing) {
      view.stop();
      this.changed();
      return;
    }
    const { row } = view;
    let last = performance.now();
    let direction = 1;
    view.playButton.replaceChildren("❚❚");
    const frame = (now) => {
      const i = this.indexOf(view);
      if (i < 0 || this.results[i].slider === undefined) return view.stop();
      const { min, max } = this.sliderRange(row, this.results[i].slider);
      let v = this.results[i].slider + direction * (max - min) * Math.min(0.1, (now - last) / 4000);
      last = now;
      if (v >= max) [v, direction] = [max, -1];
      if (v <= min) [v, direction] = [min, 1];
      view.playing = requestAnimationFrame(frame);
      this.setNumber(view, v);
    };
    view.playing = requestAnimationFrame(frame);
  }

  /** Moves a point such as (1, 2) or (a, 2) with a slider a. With place null only tells whether that is possible. */
  dragPoint(at, plot, place, drag) {
    if (!plot.node) return false;
    const coordinates = plot.node.items.map((node) => {
      if (node.t === "num" || node.t === "neg" && node.a.t === "num") return { fixed: false };
      if (node.t === "id") {
        const slider = this.results.findIndex((result) => result.name === node.n && result.slider !== undefined);
        if (slider >= 0) return { slider };
      }
      return { fixed: true };
    });
    if (coordinates.every((c) => c.fixed)) return false;
    if (!place) return true;
    const view = this.rows[at];
    const values = coordinates.map((c, i) => c.fixed ? plot.points[0][i] : place[i]);
    const texts = view.row.latex.match(/^(.*?)(\\left\(|\\mleft\(|\()(.*),(.*?)(\\right\)|\\mright\)|\))\s*$/s);
    if (!texts) return false;
    const write = (i, text) => coordinates[i].fixed || coordinates[i].slider !== undefined ? text : String(values[i]);
    const latex = texts[1] + texts[2] + write(0, texts[3]) + "," + write(1, texts[4]) + texts[5];
    if (latex !== view.row.latex) {
      view.row.latex = latex;
      view.field.setValue(latex, { silenceNotifications: true });
    }
    coordinates.forEach((c, i) => { if (c.slider !== undefined) this.setNumber(this.rows[c.slider], values[i]); });
    this.refresh();
    this.changed({ group: drag });
    return values;
  }

  // ---- popups ------------------------------------------------------------------------------------------

  closePopup() {
    this.popup?.remove();
    this.popup = null;
    if (this.layout?.isConnected) this.reportHeight();
  }

  openPopup(className, ...children) {
    const same = this.popup?.classList.contains(className);
    this.closePopup();
    if (same) return false;
    this.popup = el("div", { class: `popup ${className}` }, ...children);
    this.layout.append(this.popup);
    this.reportHeight();
    return true;
  }

  toggleHelp() {
    this.openPopup("help",
      el("b", {}, "Type"), el("div", { class: "keys" }, ...HELP.flatMap(([keys, latex]) => [el("code", {}, keys), el("span", { html: markup(latex) })])),
      el("b", {}, "Examples"), el("div", { class: "examples" }, ...EXAMPLES[this.scene.mode].map((latex) =>
        el("button", { html: markup(latex), onclick: () => {
          this.closePopup();
          const last = this.scene.rows.at(-1);
          if (last.type === "math" && !last.latex.trim()) {
            last.latex = latex;
            this.rebuildRows();
            this.changed();
            this.focusRow(this.rows.length - 1);
          }
          else this.insertRow(this.scene.rows.length, { ...this.newRow(), latex });
        } }))),
      el("p", {}, "Enter: next formula. → or Space: out of a fraction, a root or a power. ↑ ↓: between limits and formulas. Shift+Enter: finish."
        + (this.scene.mode === "3d" ? " Wheel: zoom inside the cube. Ctrl + wheel: the size of the cube." : "")));
  }

  /** Marks the button of where the graph is seen from. */
  showSide() {
    const [top, side] = this.views.children;
    top.classList.toggle("on", this.graph.isFromTop);
    side.classList.toggle("on", !this.graph.isFromTop);
  }

  /** By default only a real graphics card is used. */
  usesGpu() {
    const card = graphicsCard();
    return card !== null && (this.options.gpu ?? !card.isSoftware);
  }

  gpuSetting() {
    const card = graphicsCard();
    const name = !card ? "not available in this IDE's browser" : card.isSoftware ? "only imitated by the processor here" : card.name;
    return el("label", { class: "gpu", title: "Draws 3D graphs with the graphics card" },
      el("input", { type: "checkbox", checked: this.usesGpu(), disabled: !card, onchange: (event) => {
        this.options.gpu = event.target.checked;
        this.onOption("gpu", this.options.gpu);
        this.graph.gpuFailed = false;
        this.graph.draw();
      } }), " Use GPU", el("div", {}, name));
  }

  toggleSettings() {
    this.openPopup("settings", ...this.settings());
  }

  settings() {
    const { scene } = this;
    const choice = (name, ...options) => this.choice(scene[name], (value) => this.set(name, value), ...options);
    const children = [
      choice("degrees", [false, "Radians", "sin(π) = 0"], [true, "Degrees", "sin(180) = 0"]),
      choice("complex", [false, "Real", "√−1 is undefined"], [true, "Complex", "√−1 = i"]),
    ];
    if (scene.mode !== "none") {
      children.unshift(this.axisSettings(), this.choice(scene.polar, (polar) => {
        if (polar) for (const axis of ["x", "y"]) this.graph.setLog(axis, false);  // circles need normal axes
        this.set("polar", polar);
        this.renewSettings();
      }, [false, "Rectangular", "The grid is made of squares"], [true, "Polar", "The grid is made of circles and angles"]));
      const check = (name, text) => el("label", {}, el("input", { type: "checkbox", checked: scene[name], onchange: (event) => this.set(name, event.target.checked) }), ` ${text}`);
      children.push(el("div", {}, check("grid", "Grid"), " ", check("axes", "Axes")));
      if (scene.mode === "3d") children.push(this.gpuSetting());
    }
    return children;
  }

  /** Shows what has changed because of another setting. */
  renewSettings() {
    this.popup?.replaceChildren(...this.settings());
  }

  /** Buttons of which one is on: [value, text, title]. */
  choice(chosen, onChoice, ...options) {
    return el("div", { class: "modes" }, ...options.map(([value, text, title]) =>
      el("button", { class: chosen === value ? "on" : "", title, onpointerdown: keepFocus, onclick: (event) => {
        for (const button of event.currentTarget.parentElement.children) button.classList.toggle("on", button === event.currentTarget);
        onChoice(value);
      } }, text)));
  }

  /** A line for each axis: from where to where it reaches, the step between its numbers, and whether it is logarithmic. */
  axisSettings() {
    const { graph } = this;
    const limits = graph.limits();
    const lines = Object.keys(limits).flatMap((axis) => {
      const log = isLog(graph.view, axis);
      const set = (end) => (v) => {
        limits[axis][end] = toPlace(v, log);
        if (Object.values(limits).every(([min, max]) => Number.isFinite(min) && max > min)) graph.setLimits(structuredClone(limits));  // else wait for the other end
      };
      const field = (end) => this.numberInput(Number(fromPlace(limits[axis][end], log).toPrecision(4)), set(end));
      // The circles of a polar grid have one step, that of x.
      const isCircles = this.scene.polar && axis !== "z";
      const step = this.numberInput(graph.view[`step${axis}`], (v) => graph.setStep(axis, v > (log ? 1 : 0) ? v : undefined), "auto");
      step.title = log ? "What the next number is multiplied with: 10 is for 1, 10, 100" : isCircles ? "The distance between circles" : "The distance between numbers, such as 2 or pi/2; empty for automatic";
      return [
        el("div", { class: "range" }, field(0), ` ≤ ${axis} ≤ `, field(1)),
        isCircles && axis === "y" ? el("span") : el("label", { class: "range" }, log ? "step ×" : "step", step),
        this.choice(log, (value) => {
          if (value && axis !== "z" && this.scene.polar) this.set("polar", false);
          graph.setLog(axis, value);
          this.renewSettings();
        }, [false, "Normal", "1, 2, 3"], [true, "Log", "Logarithmic: 1, 10, 100"]),
      ];
    });
    return el("div", { class: "axes" }, ...lines);
  }

  chooseColor(view, row) {
    const plots = this.results[this.indexOf(view)].plots;
    const toggle = this.scene.mode !== "3d" || !plots.some(isSurface) ? null
      : el("label", {}, el("input", { type: "checkbox", checked: isSeeThrough(plots, row.seeThrough), onchange: (event) => {
        row.seeThrough = event.target.checked;
        this.refresh();
        this.changed();
      } }), " Transparent");
    const palette = el("div", { class: "swatches" }, ...COLORS.map((color) => el("button", { style: `background:${color}`, onpointerdown: keepFocus, onclick: () => {
      row.color = color;
      row.hidden = false;
      this.closePopup();
      this.refresh();
      this.changed();
    } })));
    if (!this.openPopup("colors", toggle, palette)) return;
    this.placePopup(view.dot);
  }

  placePopup(button) {
    const place = button.getBoundingClientRect();
    this.popup.style.left = `${Math.min(place.left, this.layout.offsetWidth - this.popup.offsetWidth - 8)}px`;
    this.popup.style.top = `${place.bottom + 4}px`;
    this.reportHeight();
  }
}
