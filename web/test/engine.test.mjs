// Copyright (c) 2026 Dmytro Prytula
// SPDX-License-Identifier: MIT

import assert from "node:assert/strict";
import { test } from "node:test";
import { analyze } from "../src/engine.js";
import { withLoweredDifferential, withMatrices } from "../src/latex.js";
import { Frame, contour, joinSegments, sampleFunction, simplify } from "../src/plot2d.js";
import { buildScene } from "../src/plot3d.js";
import { documentLatex, parseScene, portableLatex } from "../src/scene.js";

const run = (mode, ...rows) => analyze({ mode, rows: rows.map((latex) => ({ type: "math", latex })) });
const value = (...rows) => run("none", ...rows).at(-1).value;
const error = (mode, ...rows) => run(mode, ...rows).at(-1).error;
const plot = (mode, ...rows) => {
  const result = run(mode, ...rows).at(-1);
  assert.equal(result.error, undefined, `${rows.at(-1)}: ${result.error}`);
  assert.ok(result.plots.length > 0, `${rows.at(-1)} draws nothing`);
  return result.plots[0];
};
const close = (actual, expected, tolerance = 1e-8) => assert.ok(Math.abs(actual - expected) < tolerance, `${actual} is not ${expected}`);

test("values", () => {
  for (const [latex, expected] of [
    ["1+2\\cdot3", "7"], ["2^{10}", "1024"], ["2^34", "32"], ["-2^2", "-4"], ["\\frac{1}{4}", "0.25"], ["\\frac12", "0.5"],
    ["\\sqrt{16}", "4"], ["\\sqrt[3]{27}", "3"], ["\\left(-8\\right)^{\\frac{1}{3}}", "-2"], ["5!", "120"],
    ["\\sin\\left(\\pi\\right)", "0"], ["\\sin^{2}\\left(1\\right)+\\cos^{2}\\left(1\\right)", "1"], ["\\sin^{-1}\\left(1\\right)", "1.570796327"],
    ["\\cos0", "1"], ["\\ln e^{2}", "2"], ["\\log_{2}8", "3"], ["\\log100", "2"], ["\\left|-3\\right|", "3"], ["|-3|+|2|", "5"],
    ["\\sum_{n=1}^{100}n", "5050"], ["\\prod_{n=1}^{5}n", "120"], ["\\int_{0}^{1}x^{2}dx", "0.3333333333"],
    ["\\int_{0}^{1}x^2\\differentialD x", "0.3333333333"], ["\\int_0^1\\frac{dx}{1+x^2}", "0.7853981634"],
    ["\\int_{-\\infty}^{\\infty}e^{-x^{2}}\\mathrm{d}x", "1.772453851"], ["\\int_{1}^{\\infty}\\frac{1}{x^{2}}dx", "1"],
    ["\\int_{0}^{1}\\int_{0}^{x}xy\\,dy\\,dx", "0.125"], ["\\int_{0}^{1}\\frac{1}{x}dx", undefined],
    ["\\operatorname{gcd}\\left(12,18\\right)", "6"], ["\\binom{5}{2}", "10"], ["\\operatorname{mean}\\left(\\left[1,2,6\\right]\\right)", "3"],
    ["\\left[1...5\\right]", "\\left[1,\\ 2,\\ 3,\\ 4,\\ 5\\right]"], ["\\left[1,3...7\\right]^2", "\\left[1,\\ 9,\\ 25,\\ 49\\right]"],
    ["\\operatorname{total}\\left(\\left[1,2,...,10\\right]\\right)", "55"], ["\\left[4,5,6\\right][2]", "5"],
    ["\\frac{1}{0}", undefined], ["\\sqrt{-1}", undefined], ["\\left(1,2\\right)+\\left(3,4\\right)", "\\left(4,\\ 6\\right)"],
    ["10^{20}", "1\\times10^{20}"], ["\\lfloor2.7\\rfloor", "2"], ["2+2=", "4"], ["2+2=\\placeholder{}", "4"], ["\\sin90\\degree", "1"],
    ["\\left\\{1>2:5,7\\right\\}", "7"], ["\\begin{cases}1&2>1\\\\3&\\text{otherwise}\\end{cases}", "1"], ["2\\left(3+4\\right)", "14"],
    ["\\operatorname{erf}\\left(1\\right)", "0.8427007929"], ["\\Gamma\\left(\\frac12\\right)", "1.772453851"],
  ]) assert.equal(value(latex), expected, latex);
});

test("names", () => {
  assert.equal(value("a=3", "b=a^2", "a+b"), "12");
  assert.equal(value("a+b", "b=2a", "a=1.5", "b"), "3");
  assert.equal(value("f(x)=x^2+1", "f(3)"), "10");
  assert.equal(value("f(x,y)=xy", "f(3,4)"), "12");
  assert.equal(value("f(x)=x^3", "f'(2)"), "12");
  assert.equal(value("f(x)=x^3", "f''(2)"), "12");
  assert.equal(value("g(x)=x+1", "f(x)=g(x)g(x)", "f(2)"), "9");
  assert.equal(value("a_{1}=2", "a_{12}=5", "a_{1}a_{12}"), "10");
  assert.equal(value("x=2", "\\frac{d}{dx}x^2"), "4");
  assert.equal(value("a=2", "a(3+1)"), "8");
  assert.equal(value("P=(3,4)", "|P|+P.x"), "8");
  assert.match(error("2d", "a=b", "b=a"), /itself/);
  assert.match(error("2d", "a=1", "a=2"), /twice/);
  assert.deepEqual(run("2d", "y=mx+b")[0].missing, ["m", "b"]);
});

test("formulas that are not for calculating stay quiet without a graph", () => {
  for (const latex of ["E=mc^2", "\\int f(x)dx", "a^2+b^2=c^2", "\\lim_{x\\to0}\\frac{\\sin x}{x}=1", "\\frac{", "\\begin{pmatrix}1&2\\\\3&4\\end{pmatrix}", "\\sum_{n=1}^{\\infty}\\frac{1}{n^2}", "x\\in\\mathbb{R}", "\\vec{v}"]) {
    const [result] = run("none", latex);
    assert.equal(result.error, undefined, latex);
    assert.equal(result.value ?? undefined, undefined, latex);
  }
});

test("2D plots", () => {
  close(plot("2d", "y=x^2").f(3), 9);
  close(plot("2d", "\\sin x").f(1), Math.sin(1));
  close(plot("2d", "x^2+1=y").f(2), 5);
  close(plot("2d", "x=y^2").f(3), 9);
  close(plot("2d", "f(t)=2t").f(3), 6);
  close(plot("2d", "f(x)=x^3", "y=f'(x)").f(2), 12);
  close(plot("2d", "y=\\frac{d}{dx}\\sin x").f(0), 1);
  close(plot("2d", "y=\\int_0^x\\cos t dt").f(1), Math.sin(1));
  assert.ok(Number.isNaN(plot("2d", "y=x^2\\left\\{0<x<3\\right\\}").f(4)));
  close(plot("2d", "y=\\left\\{x<0:-1,x\\ge0:1\\right\\}").f(-2), -1);
  close(plot("2d", "x^2+y^2=1").f(0.6, 0.8), 0);
  const polar = plot("2d", "r=1+\\cos\\theta");
  close(polar.x(0), 2);
  assert.deepEqual(polar.params, ["theta"]);
  close(plot("2d", "\\left(\\cos t,\\sin t\\right)").y(1), Math.sin(1));
  assert.deepEqual(plot("2d", "\\left(1,2\\right)").points, [[1, 2]]);
  assert.deepEqual(plot("2d", "a=[1,2]", "(a,a^2)").points, [[1, 1], [2, 4]]);
  assert.equal(run("2d", "y=[1,2,3]x")[0].plots.length, 3);
  const region = plot("2d", "1<x^2+y^2\\le4");
  assert.equal(region.test(1.5, 0), true);
  assert.equal(region.test(0, 0), false);
  assert.deepEqual(region.borders.map((border) => border.strict), [true, false]);
  assert.equal(run("2d", "a=-2.5")[0].slider, -2.5);
  assert.match(error("2d", "y="), /Unfinished/);
});

test("3D plots", () => {
  close(plot("3d", "z=x^2+y^2").f(1, 2), 5);
  close(plot("3d", "x^2-y^2").f(2, 1), 3);
  assert.equal(plot("3d", "x=1").axis, 0);
  close(plot("3d", "x^2+y^2+z^2=9").f(1, 2, 2), 0);
  assert.deepEqual(plot("3d", "(t,t^2,1)").at(2), [2, 4, 1]);
  assert.deepEqual(plot("3d", "(u,v,uv)").at(2, 3), [2, 3, 6]);
  close(plot("3d", "z=r").f(3, 4), 5);
  close(plot("3d", "f(x,y)=xy").f(3, 4), 12);
  assert.equal(run("3d", "X(u,t)=ut")[0].plots.length, 0);
  assert.equal(plot("2d", "f(y)=y^2").type, "x");
  const solid = plot("3d", "x^2+y^2+z^2\\le9");
  assert.equal(solid.type, "solid");
  assert.ok(solid.sides[0].f(1, 1, 1) > 0 && solid.sides[0].f(3, 1, 1) < 0);
  const between = plot("3d", "0<z<x^2");
  assert.ok(between.sides[0].f(2, 0, 1) > 0 && between.sides[1].f(2, 0, 1) > 0 && between.sides[1].f(0, 0, 1) < 0);
  assert.equal(between.sides[1].surface.axis, 2);
  close(between.sides[1].surface.f(3, 0), 9);
  assert.ok(plot("3d", "z\\ge x+y").sides[0].f(1, 1, 3) > 0);
});

test("regression", () => {
  const rows = run("2d", "x_1=[1,2,3,4]", "y_1=[3,5,7,9]", "y_1\\sim mx_1+b", "y=mx+b");
  assert.equal(rows[2].error, undefined);
  assert.match(rows[2].value, /m=2,.*b=1,.*R\^2=1/);
  close(rows[3].plots[0].f(10), 21, 1e-4);
});

test("degrees", () => {
  assert.equal(analyze({ mode: "2d", degrees: true, rows: [{ latex: "\\sin90" }] })[0].value, "1");
  assert.equal(analyze({ mode: "2d", degrees: true, rows: [{ latex: "\\arctan1" }] })[0].value, "45");
});

test("complex numbers", () => {
  const complexValue = (...rows) => analyze({ mode: "none", complex: true, rows: rows.map((latex) => ({ latex })) }).at(-1).value;
  for (const [latex, expected] of [
    ["\\sqrt{-4}=", "2i"], ["i^2=", "-1"], ["e^{i\\pi}=", "-1"], ["1+i", null], ["\\left(1+2i\\right)\\left(3-i\\right)", "5+5i"], ["\\frac{1}{i}", "-i"],
    ["\\left|3+4i\\right|", "5"], ["\\ln\\left(-1\\right)", "3.141592654i"], ["\\arg\\left(i\\right)", "1.570796327"], ["\\overline{1+i}", "1-i"],
    ["\\operatorname{Re}\\left(2+3i\\right)", "2"], ["\\cos i", "1.543080635"], ["\\arcsin2", "1.570796327-1.316957897i"], ["2+3=", "5"], ["\\sqrt{16}=", "4"],
    ["\\left(-8\\right)^{\\frac13}", "1+1.732050808i"], ["\\int_0^{\\pi}e^{ix}dx", "2i"], ["\\sum_{n=0}^{3}i^n", "0"], ["\\sum_{i=1}^{3}i", "6"],
    ["\\sqrt{3+4i}", "2+i"], ["i^i", "0.2078795764"], ["\\operatorname{mean}\\left(\\left[1,i\\right]\\right)", "0.5+0.5i"], ["1.5^2", "2.25"],
  ]) assert.equal(complexValue(latex), expected, latex);
  assert.equal(complexValue("z=1+i", "z^2"), "2i");
  const plots = (latex) => analyze({ mode: "2d", complex: true, rows: [{ latex }] })[0].plots[0];
  assert.deepEqual(plots("3+2i").points, [[3, 2]]);
  close(plots("e^{it}").y(1), Math.sin(1));
  close(plots("y=\\sqrt{x}").f(4), 2);
  assert.ok(Number.isNaN(plots("y=\\sqrt{x}").f(-4)));
  assert.deepEqual(run("none", "3+2i")[0].missing, ["i"]);
});

test("matrices", () => {
  const b = (text) => `\\begin{bmatrix}${text}\\end{bmatrix}`;
  const A = `A=${b("1 & 2\\\\ 3 & 4")}`;
  for (const [latex, expected] of [
    ["A^2", b("7 & 10\\\\ 15 & 22")], ["A^{-1}", b("-2 & 1\\\\ 1.5 & -0.5")], ["A^T", b("1 & 3\\\\ 2 & 4")], ["\\det A", "-2"], ["|A|", "-2"],
    ["A+A", b("2 & 4\\\\ 6 & 8")], ["2A-A", b("1 & 2\\\\ 3 & 4")], ["AA^{-1}", b("1 & 0\\\\ 0 & 1")], ["A\\left(1,1\\right)", "\\left(3,\\ 7\\right)"],
    [`A${b("1\\\\ 1")}`, b("3\\\\ 7")], ["A[2,1]", "3"], ["A[2]", "\\left[3,\\ 4\\right]"], ["\\operatorname{trace}\\left(A\\right)", "5"],
    ["\\operatorname{rank}\\left([[1,2],[2,4]]\\right)", "1"], ["[[1,2],[3,4]][1,2]", "2"], ["\\frac{A}{2}", b("0.5 & 1\\\\ 1.5 & 2")],
    ["\\operatorname{eigenvalues}\\left([[2,0],[0,3]]\\right)", "\\left[2,\\ 3\\right]"], ["\\operatorname{rref}\\left([[1,2,3],[4,5,6]]\\right)", b("1 & 0 & -1\\\\ 0 & 1 & 2")],
    ["\\operatorname{eigenvalues}\\left([[2,1,0],[1,2,1],[0,1,2]]\\right)", "\\left[0.585786438,\\ 2,\\ 3.41421356\\right]"],
    ["\\operatorname{identity}\\left(2\\right)", b("1 & 0\\\\ 0 & 1")], ["\\operatorname{cross}\\left(\\left(1,0,0\\right),\\left(0,1,0\\right)\\right)", "\\left(0,\\ 0,\\ 1\\right)"],
    ["\\operatorname{dot}\\left(\\left(1,2\\right),\\left(3,4\\right)\\right)", "11"], [`${b("1 & 2")}${b("3\\\\ 4")}`, "11"], ["\\begin{vmatrix}2&1\\\\1&2\\end{vmatrix}", "3"],
    ["[[1,1],[1,0]]^{10}[1,1]", "89"],
  ]) {
    const result = run("2d", A, latex).at(-1);
    assert.equal(result.value, expected, `${latex}: ${result.error}`);
  }
  assert.equal(run("2d", A)[0].value ?? null, null);  // it is written right there
  assert.match(error("2d", A, "A+1"), /same size/);
  assert.match(error("2d", A, `A${b("1 & 2 & 3")}`), /2×2.*1×3/);
  assert.match(error("2d", `\\operatorname{eigenvalues}\\left(${b("0 & -1\\\\ 1 & 0")}\\right)`), /complex/);
  assert.equal(analyze({ mode: "none", complex: true, rows: [{ latex: `\\operatorname{eigenvalues}\\left(${b("0 & -1\\\\ 1 & 0")}\\right)` }] })[0].value, "\\left[-i,\\ i\\right]");
  assert.equal(run("2d", `${b("1 & 2\\\\ 2 & 4")}^{-1}`)[0].value.includes("undefined"), true);
  close(plot("2d", `y=\\det${b("x & 1\\\\ 1 & x")}`).f(3), 8);
  close(plot("2d", A, "A\\left(\\cos t,\\sin t\\right)").x(0), 1);
});

test("a value without a slider", () => {
  const [a, b] = analyze({ mode: "2d", rows: [{ latex: "a=2", fixed: true }, { latex: "y=ax" }] });
  assert.equal(a.slider, undefined);
  close(b.plots[0].f(3), 6);
});

test("lists of lists turn into matrices", () => {
  const identity = "\\begin{bmatrix}1 & 0\\\\ 0 & 1\\end{bmatrix}";
  assert.equal(withMatrices("[[1,0],[0,1]]"), identity);
  assert.equal(withMatrices("C=\\left\\lbrack\\left\\lbrack1,0\\right\\rbrack,\\left\\lbrack0,1\\right\\rbrack\\right\\rbrack"), `C=${identity}`);
  assert.equal(withMatrices("\\det[[\\frac{1}{2},f(1,2)]]"), "\\det\\begin{bmatrix}\\frac{1}{2} & f(1,2)\\end{bmatrix}");
  for (const other of ["[1,2]", "[[1,2],[3]]", "A[[1,2]]", "[[1...3]]", "\\left\\lbrack1,2\\right\\rbrack"]) assert.equal(withMatrices(other), other);
});

test("scenes of the first version", () => {
  const { view3, complex, rows } = parseScene('{"mode":"3d","rows":[],"view3":{"turn":1,"tilt":0.5,"size":3}}');
  assert.deepEqual(view3, { turn: 1, tilt: 0.5, x: [-3, 3], y: [-3, 3], z: [-3, 3] });
  assert.equal(complex, false);
  assert.deepEqual(rows, []);
});

test("derivatives in every notation", () => {
  const D = (top, bottom) => `\\frac{${top}}{${bottom}}`;
  close(plot("2d", `y=${D("d", "dx")}x^3`).f(2), 12);
  close(plot("2d", `y=${D("d", "\\differentialD x")}\\sin x`).f(0), 1);
  close(plot("2d", `y=${D("\\partial", "\\partial x")}x^3`).f(2), 12);
  close(plot("2d", "f(x)=x^3", D("df", "dx")).f(2), 12);
  close(plot("2d", "f(t)=t^3", D("d^2f", "dx^2")).f(2), 12);
  close(plot("2d", "f(x)=x^3", D("df(x)", "dx")).f(2), 12);
  close(plot("2d", "y=x^3", D("dy", "dx")).f(2), 12);
  close(plot("2d", "a=x^2", "b=a+x", `y=${D("d", "dx")}b`).f(2), 5);  // through other names
  close(plot("2d", "k=3", "g(x)=kx^2", `y=${D("d", "dx")}g(x)`).f(2), 12);
  assert.match(error("2d", D("dy", "dx")), /Write y/);
  close(plot("3d", "z=x^2y", D("\\partial z", "\\partial x")).f(2, 3), 12);
  close(plot("3d", "f(x,y)=x^2y^3", D("\\partial f", "\\partial y")).f(2, 1), 12);
  close(plot("3d", "f(x,y)=x^2y^3", D("\\partial^2f", "\\partial x\\partial y")).f(2, 1), 12, 1e-6);
  assert.match(error("3d", "f(x,y)=xy", D("\\partial f", "\\partial t")), /no t/);
  assert.equal(value("x=2", D("d", "dx") + "x^2="), "4");
  assert.equal(value("x=2", "y=x^3", D("dy", "dx") + "="), "12");
  assert.equal(value("d=6", "x=2", D("d", "x")), "3");  // an ordinary fraction
});

test("a matrix with one column is an arrow", () => {
  const column = (...items) => `\\begin{bmatrix}${items.join("\\\\")}\\end{bmatrix}`;
  assert.deepEqual(plot("3d", `v=${column(1, 2, 3)}`), { type: "arrow3", to: [1, 2, 3] });
  assert.deepEqual(plot("3d", "[[1],[2],[3]]"), { type: "arrow3", to: [1, 2, 3] });
  assert.deepEqual(plot("3d", "A=[[0,1,0],[1,0,0],[0,0,2]]", `A${column(1, 2, 3)}`), { type: "arrow3", to: [2, 1, 6] });
  assert.deepEqual(plot("3d", column(1, 2)), { type: "arrow3", to: [1, 2, 0] });
  assert.deepEqual(plot("2d", column(1, 2)), { type: "arrow", to: [1, 2] });
  for (const [mode, latex] of [["2d", column(1, 2, 3)], ["3d", "[[1,2],[3,4]]"], ["none", column(1, 2)]]) {
    const [result] = run(mode, latex);
    assert.equal(result.error, undefined);
    assert.equal(result.plots.length, 0);
  }
});

test("LaTeX for other programs", () => {
  for (const [latex, expected] of [
    ["\\int_0^1x^2\\differentialD x", "\\int_0^1x^2\\,dx"], ["\\frac{d}{\\differentialD x}x^3", "\\frac{d}{dx}x^3"], ["\\frac{\\differentialD x}{x}", "\\frac{dx}{x}"],
    ["\\operatorname{\\mathrm{det}}A", "\\det A"], ["\\operatorname{\\mathrm{inv}}\\left(A\\right)", "\\operatorname{inv}\\left(A\\right)"],
    ["\\left\\lbrack1,2\\right\\rbrack", "\\left[1,2\\right]"], ["x\\left\\lbrace0<x\\right\\rbrace", "x\\left\\{0<x\\right\\}"],
    ["\\exponentialE^{\\imaginaryI\\pi}", "e^{i\\pi}"], ["90\\degree", "90^{\\circ}"], ["\\frac{1}{\\placeholder{}}", "\\frac{1}{\\square }"],
  ]) assert.equal(portableLatex(latex), expected);
  const scene = { mode: "none", rows: [{ type: "note", text: "50% of a_1" }, { type: "math", latex: "2+3=" }, { type: "math", latex: "\\sqrt{16}" }, { type: "math", latex: "" }] };
  assert.equal(documentLatex(scene, analyze(scene)), "50\\% of a\\_1\n\\[\n2+3=5\n\\]\n\\[\n\\sqrt{16}\n\\]");
});

test("lines are joined and simplified without moving", () => {
  const frame = new Frame({ x: 0, y: 0, w: 20, ratio: 1 }, 800, 600);
  const circle = joinSegments(contour((x, y) => x * x + y * y - 9, frame));
  assert.equal(circle.length, 1);
  for (const [px, py] of simplify(circle[0])) close(Math.hypot(frame.x(px), frame.y(py)), 3, 1e-3);
  const [wave] = sampleFunction(Math.sin, frame);
  const simple = simplify(wave);
  assert.ok(simple.length < wave.length / 4, `${simple.length} of ${wave.length}`);
  for (let i = 1; i < simple.length; i++) {  // the middle of every piece is still on the curve
    const [px, py] = [(simple[i - 1][0] + simple[i][0]) / 2, (simple[i - 1][1] + simple[i][1]) / 2];
    assert.ok(Math.abs(frame.py(Math.sin(frame.x(px))) - py) < 0.08);
  }
  assert.equal(sampleFunction((x) => 1 / x, frame).length, 2);
});

test("surfaces are solid or see-through as the user wants", () => {
  const view = { turn: 0, tilt: 0.5, x: [-5, 5], y: [-5, 5], z: [-5, 5] };
  const build = (latex, seeThrough) => {
    const { meshes, layers } = buildScene([{ color: "#2f6fb7", plots: run("3d", latex)[0].plots, ranges: {}, seeThrough }], view);
    return [meshes.length > 0, layers.length];
  };
  assert.deepEqual(build("z=xy"), [true, 0]);
  assert.deepEqual(build("z=xy", true), [false, 1]);
  assert.deepEqual(build("z<xy"), [false, 1]);
  assert.deepEqual(build("z<xy", false), [true, 0]);
});

test("conditions cut 3D surfaces and solids", () => {
  const surface = plot("3d", "z=0\\left\\{xy<1\\right\\}\\left\\{1\\le x\\le2\\right\\}");
  assert.equal(surface.f(5, 5), 0);  // all of it, and where to cut
  assert.ok(surface.only(1.5, 0.1, 0) > 0 && surface.only(1.5, 3, 0) < 0 && surface.only(0, 0, 0) < 0);
  const either = plot("3d", "x=1\\left\\{0\\le z\\le y,y\\le z\\le0\\right\\}");
  assert.ok(either.only(1, 2, 1) > 0 && either.only(1, -2, -1) > 0 && either.only(1, 2, -1) < 0);
  const solid = plot("3d", "0\\le z\\left\\{z\\le\\frac{x}{y}\\right\\}\\left\\{0\\le x\\le7\\right\\}\\left\\{1\\le y\\le4\\right\\}");
  assert.equal(solid.sides.length, 6);
  const inside = (x, y, z) => solid.sides.every(({ f }) => f(x, y, z) >= 0);
  assert.ok(inside(4, 2, 1) && !inside(4, 2, 3) && !inside(8, 2, 1) && !inside(4, 5, 0.1));
});

test("the cross of two columns, and of numbers", () => {
  assert.equal(value("(1,0,0)\\times(0,1,0)"), "\\left(0,\\ 0,\\ 1\\right)");
  assert.equal(value("|(1,2,3)\\times(4,5,6)|^2"), "54");
  assert.equal(value("3\\times4"), "12");
  assert.equal(value("[[1],[0],[0]]\\times[[0],[1],[0]]"), "\\begin{bmatrix}0\\\\ 0\\\\ 1\\end{bmatrix}");
  assert.equal(value("(1,2)\\cdot(3,4)"), "11");
});

test("integrals to infinity", () => {
  assert.equal(value("\\int_1^{\\infty}\\frac{1}{\\sqrt{x^3}}dx"), "2");
  assert.equal(value("\\int_0^{\\infty}e^{-x}dx"), "1");
  assert.equal(value("\\int_{-\\infty}^{0}e^{x}dx"), "1");
  assert.equal(value("\\int_0^{\\infty}\\frac{1}{1+x^2}dx"), "1.570796327");
  assert.equal(value("\\int_1^{\\infty}\\frac{1}{x^{1.2}}dx"), "5");
  assert.equal(value("\\int_0^{\\infty}\\frac{1}{\\sqrt{2\\pi}}e^{-\\frac{(x-100)^2}{2}}dx"), "1");
  assert.equal(value("\\int_{-\\infty}^{\\infty}\\frac{1}{\\sqrt{2\\pi}}e^{-\\frac{(x-100)^2}{2}}dx"), "1");
  assert.equal(value("\\int_0^{1000}\\frac{1}{\\sqrt{2\\pi}}e^{-\\frac{(x-300)^2}{2}}dx"), "1");
  assert.equal(value("\\int_0^{\\infty}0dx"), "0");
  for (const diverges of ["\\int_1^{\\infty}\\frac{1}{x}dx", "\\int_1^{\\infty}\\frac{1}{\\sqrt{x}}dx", "\\int_0^{\\infty}xdx", "\\int_1^{\\infty}\\frac{1}{\\sqrt{x^2+x}}dx", "\\int_{-\\infty}^{-1}\\frac{1}{x}dx", "\\int_2^{\\infty}\\frac{1}{\\ln x}dx", "\\int_0^{\\infty}1dx"]) assert.equal(value(diverges) ?? undefined, undefined, diverges);
});

test("norms", () => {
  const v = "\\begin{bmatrix}3\\\\ -4\\end{bmatrix}";
  const A = "\\begin{bmatrix}1 & 2\\\\ 3 & 4\\end{bmatrix}";
  for (const [latex, expected] of [[`\\Vert ${v}\\Vert_2`, "5"], [`\\Vert ${v}\\Vert`, "5"], [`\\left\\Vert ${v}\\right\\Vert_1=`, "7"], [`\\|${v}\\|_{\\infty}`, "4"],
    [`\\lVert ${v}\\rVert_2^2`, "25"], [`\\Vert ${v}\\Vert_0`, "2"], [`\\Vert ${v}\\Vert_3`, "4.497941445"], ["\\Vert(1,2,2)\\Vert_2", "3"], ["2\\Vert[3,4]\\Vert_2+1", "11"], ["\\Vert-3\\Vert_2", "3"],
    [`\\Vert ${A}\\Vert_1`, "6"], [`\\Vert ${A}\\Vert_{\\infty}`, "7"], [`\\Vert ${A}\\Vert_F`, "5.477225575"], [`\\Vert ${A}\\Vert_{F}^2`, "30"], [`\\Vert ${A}\\Vert_2`, "5.464985704"],
    [`\\Vert ${A}\\Vert_{*}`, "5.830951895"], [`\\operatorname{norm}\\left(${v}\\right)`, "5"], [`\\operatorname{norm}\\left(${v},1\\right)`, "7"]]) assert.equal(value(latex), expected, latex);
  assert.match(run("2d", `\\Vert ${A}\\Vert_3`)[0].error, /1, 2, ∞, F/);
  const circle = plot("2d", "\\Vert(x,y)\\Vert_1=2");
  close(circle.f(1, 1), 0);
  assert.equal(run("none", "v=\\begin{bmatrix}3\\\\ 4\\end{bmatrix}", "p=1", "\\Vert v\\Vert_p").at(-1).value, "7");
  assert.equal(analyze({ mode: "none", complex: true, rows: [{ type: "math", latex: "\\Vert\\begin{bmatrix}3i & 0\\\\ 0 & 2\\end{bmatrix}\\Vert_2" }] })[0].value, "3");
});

test("a times sign where only x makes sense", () => {
  assert.equal(value("\\int_{-\\infty}^{\\infty}e^{-\\times^2}dx"), "1.772453851");
  const { rows } = parseScene("mode: none\nformula: \\int_{-\\infty}^{\\infty}e^{-\\times^2}dx\nformula: 3\\times4\nformula: a\\times(-b)\\times c");
  assert.deepEqual(rows.map(({ latex }) => latex), ["\\int_{-\\infty}^{\\infty}e^{-x^2}dx", "3\\times4", "a\\times(-b)\\times c"]);
});

test("a dx that was typed in the exponent", () => {
  assert.equal(withLoweredDifferential("\\int_{-\\infty}^{\\infty}e^{-x^2dx}"), "\\int_{-\\infty}^{\\infty}e^{-x^2}dx");
  assert.equal(withLoweredDifferential("\\int_0^1x^{2dx}"), "\\int_0^1x^{2}dx");
  assert.equal(withLoweredDifferential("\\int_0^1e^{-xdx}"), "\\int_0^1e^{-x}dx");
  assert.equal(withLoweredDifferential("\\int_0^1e^{-x^{2dx}}"), "\\int_0^1e^{-x^{2}}dx");
  for (const other of ["e^{-x^2dx}", "\\int_0^1e^{dx}", "\\int_0^1e^{-dx}", "\\int_0^1e^{x}dx", "\\int_0^1\\int_0^1 xdx e^{ydy", "\\int_0^1xdx+e^{2dx}"]) assert.equal(withLoweredDifferential(other), null, other);
  assert.equal(value("|\\begin{bmatrix}3\\\\ 4\\end{bmatrix}|"), "5");
  assert.equal(value("|\\begin{bmatrix}1 & 2\\\\ 3 & 4\\end{bmatrix}|"), "-2");
});

test("norms that were typed as empty pairs of bars", () => {
  const { rows } = parseScene("mode: none\nformula: 2\\left|\\right|v\\left|\\right|_2\nformula: \\left|x\\right|");
  assert.deepEqual(rows.map(({ latex }) => latex), ["2\\left\\Vert v\\right\\Vert_2", "\\left|x\\right|"]);
});

const column = (...v) => `\\begin{bmatrix}${v.join("\\\\ ")}\\end{bmatrix}`;

test("segments", () => {
  const of = (a, b) => `\\operatorname{segment}\\left(${a},${b}\\right)`;
  assert.deepEqual(plot("3d", of(column(1, 2, 3), column(4, 5, 6))), { type: "segment3", from: [1, 2, 3], to: [4, 5, 6] });
  assert.deepEqual(plot("2d", of(column(1, 2), column(3, 4))), { type: "segment", from: [1, 2], to: [3, 4] });
  const rows = run("3d", `a=${column(1, 0, 0)}`, `b=${column(0, 2, 0)}`, "k=3", `s=${of("a", "a+kb")}`, "\\operatorname{len}(s)", "|s|", "\\operatorname{length}(s)");
  assert.deepEqual(rows[3].plots, [{ type: "segment3", from: [1, 0, 0], to: [1, 6, 0] }]);
  assert.equal(rows[3].value ?? null, null);
  assert.deepEqual(rows.slice(4).map((row) => row.value), ["6", "6", "6"]);
  assert.equal(run("2d", `p=${column(1, 2)}`, of("p", "[2,3,4]p"))[1].plots.length, 3);
  for (const [mode, a, b] of [["3d", "1", "2"], ["3d", "(1,2,3)", "(4,5,6)"], ["3d", column(1, 2), column(1, 2, 3)], ["3d", "[[1,2,3]]", "[[4,5,6]]"]]) assert.match(error(mode, of(a, b)), /two 2×1 matrices in 2D, and two 3×1/);
  assert.match(error("2d", of(column(1, 2, 3), column(4, 5, 6))), /In 2D both ends are 2×1/);
  assert.match(error("3d", of(column(1, 2), column(4, 5))), /In 3D both ends are 3×1/);
  assert.match(error("3d", `${of(column(0, 0, 0), column(1, 1, 1))}+1`), /segment/);
  assert.match(error("2d", of(column(0, 0), column("t", 1))), /slider/);
});

test("e to the power of a matrix", () => {
  const entries = (latex, ...more) => run("none", ...more, latex).at(-1).value.match(/-?[\d.]+(?=[ \\]|$)/g).map(Number);
  const near = (latex, expected, ...more) => entries(latex, ...more).forEach((v, i) => close(v, expected[i], 1e-4));
  near("e^A", [51.969, 74.7366, 112.105, 164.074], "A=[[1,2],[3,4]]");
  near("\\exp(A)", [51.969, 74.7366, 112.105, 164.074], "A=[[1,2],[3,4]]");
  assert.equal(value("e^{[[0,0],[0,0]]}"), "\\begin{bmatrix}1 & 0\\\\ 0 & 1\\end{bmatrix}");
  assert.equal(value("A=[[0,-\\pi],[\\pi,0]]", "e^A"), "\\begin{bmatrix}-1 & 0\\\\ 0 & -1\\end{bmatrix}");  // half a turn
  assert.equal(value("N=[[0,1],[0,0]]", "e^{3N}"), "\\begin{bmatrix}1 & 3\\\\ 0 & 1\\end{bmatrix}");
  assert.equal(value("D=[[1,0],[0,3]]", "2^D"), "\\begin{bmatrix}2 & 0\\\\ 0 & 8\\end{bmatrix}");
  assert.equal(value("A=[[1,2],[3,4]]", "e^Ae^{-A}"), "\\begin{bmatrix}1 & 0\\\\ 0 & 1\\end{bmatrix}");
  assert.equal(value("A=[[-40,0],[0,40]]", "\\ln((e^A)[2,2])"), "40");
  assert.equal(value("A=[[1,2],[3,4]]", "\\sum_{n=0}^{60}\\frac{A^n}{n!}"), value("A=[[1,2],[3,4]]", "e^A"));
  assert.match(error("2d", "e^{[[1,2,3],[4,5,6]]}"), /square/);
  assert.equal(analyze({ mode: "none", complex: true, rows: ["A=[[0,\\pi],[\\pi,0]]", "e^{iA}"].map((latex) => ({ type: "math", latex })) })[1].value, "\\begin{bmatrix}-1 & 0\\\\ 0 & -1\\end{bmatrix}");
});

test("matrices where numbers were", () => {
  const given = [`a=${column(3, 1, 1)}`, `b=${column(1, 3, 2)}`, `p=${column(1, 2)}`];
  for (const [latex, expected] of [["a\\cdot b", "8"], ["\\operatorname{distance}(a,b)", "3"], ["\\operatorname{midpoint}(a,b)", "\\begin{bmatrix}2\\\\ 2\\\\ 1.5\\end{bmatrix}"],
    ["\\operatorname{total}([p,2p])", "\\begin{bmatrix}3\\\\ 6\\end{bmatrix}"], ["\\operatorname{mean}([p,3p])", "\\begin{bmatrix}2\\\\ 4\\end{bmatrix}"],
    ["\\int_0^1tpdt", "\\begin{bmatrix}0.5\\\\ 1\\end{bmatrix}"], ["\\sum_{n=1}^{3}np", "\\begin{bmatrix}6\\\\ 12\\end{bmatrix}"], ["\\operatorname{len}(a)", "3.31662479"], ["\\operatorname{len}([1,2,5])", "3"]]) {
    assert.equal(value(...given, latex), expected, latex);
  }
  assert.equal(value(...given, "f(t)=t^2p", "f'(3)"), "\\begin{bmatrix}6\\\\ 12\\end{bmatrix}");
  assert.deepEqual(run("2d", ...given, "[1,2]p").at(-1).plots, [{ type: "arrow", to: [1, 2] }, { type: "arrow", to: [2, 4] }]);
  const circle = plot("2d", column("\\cos t", "\\sin t"));
  assert.equal(circle.type, "curve");
  close(circle.y(Math.PI / 2), 1);
  const flow = plot("2d", "A=[[0,-1],[1,0]]", `e^{At}${column(1, 0)}`);
  close(flow.x(1), Math.cos(1));
  close(flow.y(2), Math.sin(2));
  assert.equal(plot("3d", column("\\cos t", "\\sin t", "t")).type, "curve3");
  assert.equal(plot("3d", column("u", "v", "uv")).type, "patch");
  assert.ok(!/vector/i.test(["\\operatorname{dot}(1,2)", "\\operatorname{cross}(1,2)", "\\Vert(1<2)\\Vert"].map((latex) => error("2d", latex)).join()));
});

test("segments are cut off at the box", () => {
  const view = { turn: 0, tilt: 0, x: [-1, 1], y: [-1, 1], z: [-1, 1] };
  const drawn = (from, to, more = {}) => buildScene([{ color: "#d0433b", plots: [{ type: "segment3", from, to }], ranges: {} }], { ...view, ...more }).curves[0].points;
  assert.deepEqual(drawn([-3, 0, 0], [0.5, 0, 0]), [[-1, 0, 0], [0.5, 0, 0]]);
  assert.deepEqual(drawn([2, 2, 2], [3, 2, 2]), []);
  assert.equal(drawn([1, 1, 1], [5, 5, 5], { log: "z", z: [0, 2] }).length, 401);
});

const fn = (name, ...args) => `\\operatorname{${name}}\\left(${args.join(",")}\\right)`;

test("several names at once", () => {
  const rows = run("none", "A=[[1,2],[3,4],[5,6]]", `U,S,V=${fn("svd", "A")}`, "USV^T", `Q,R=${fn("qr", "A")}`, "QR", "a,b=[3,4]", "a+b");
  assert.equal(rows[2].value, "\\begin{bmatrix}1 & 2\\\\ 3 & 4\\\\ 5 & 6\\end{bmatrix}");
  assert.equal(rows[4].value, rows[2].value);
  assert.equal(rows[6].value, "7");
  assert.match(rows[1].value, /^U=.*S=.*V=/);
  assert.match(error("2d", "A=[[1,2],[3,4]]", `U,S=${fn("svd", "A")}`), /2 names, but 3 values/);
  assert.match(error("2d", `U,S,x=${fn("svd", "[[1,2],[3,4]]")}`), /x already has a meaning/);
  assert.match(error("2d", "a,b=3"), /only one value/);
});

test("activations and attention", () => {
  assert.equal(value(fn("relu", "[[-1,2],[3,-4]]")), "\\begin{bmatrix}0 & 2\\\\ 3 & 0\\end{bmatrix}");
  assert.equal(value(fn("softmax", "[0,0]")), "\\left[0.5,\\ 0.5\\right]");
  assert.equal(value(fn("softmax", "[[0],[0]]")), "\\begin{bmatrix}0.5\\\\ 0.5\\end{bmatrix}");
  assert.equal(value(fn("softmax", "[[0,0],[5,5]]")), "\\begin{bmatrix}0.5 & 0.5\\\\ 0.5 & 0.5\\end{bmatrix}");  // each row
  assert.equal(value(fn("softmax", "[0,\\ln 3]", "0.5")), "\\left[0.1,\\ 0.9\\right]");
  assert.equal(value("[[1,2],[3,4]]\\odot[[2,0],[1,1]]"), "\\begin{bmatrix}2 & 0\\\\ 3 & 4\\end{bmatrix}");
  assert.equal(value("Q=[[1,0],[0,1]]", "K=Q", "V=[[1,2],[3,4]]", "d=2", `${fn("softmax", "\\frac{QK^T}{\\sqrt{d}}")}V`), "\\begin{bmatrix}1.66048 & 2.66048\\\\ 2.33952 & 3.33952\\end{bmatrix}");
  close(plot("2d", `y=${fn("gelu", "x")}`).f(1), 0.8413447, 1e-6);
  close(plot("2d", `y=${fn("softmax", "[x,0]")}[1]`).f(0), 0.5);
});

test("gradients of the functions of other rows", () => {
  const f = "f(x,y)=x^2+3xy";
  assert.equal(value(f, "p=[[1],[2]]", fn("grad", "f", "p")), "\\begin{bmatrix}8\\\\ 3\\end{bmatrix}");
  assert.equal(value(f, "p=[[1],[2]]", "\\nabla f(p)"), "\\begin{bmatrix}8\\\\ 3\\end{bmatrix}");
  assert.equal(value(f, "\\nabla f(1,2)"), "\\begin{bmatrix}8\\\\ 3\\end{bmatrix}");
  assert.equal(value(f, fn("hessian", "f", "[[1],[2]]")), "\\begin{bmatrix}2 & 3\\\\ 3 & 0\\end{bmatrix}");
  assert.equal(value("A=[[2,1],[1,3]]", "L(w)=w^TAw", fn("grad", "L", "[[1],[1]]")), "\\begin{bmatrix}6\\\\ 8\\end{bmatrix}");  // of a matrix
  assert.equal(value("F(a,b)=[[ab],[a^2]]", fn("jacobian", "F", "[[2],[3]]")), "\\begin{bmatrix}3 & 2\\\\ 4 & 0\\end{bmatrix}");
  assert.equal(value("g(a)=a^3", fn("grad", "g", "2")), "12");
  assert.equal(value(f, `p=[[1],[2]]`, `${fn("eigenvalues", fn("hessian", "f", "p"))}`).startsWith("\\left[-2.16"), true);
  assert.match(error("2d", fn("grad", "3", "[[1],[2]]")), /function from another row/);
  assert.match(error("2d", f, fn("grad", "f", "[[1],[2],[3]]")), /needs 2 values, and the place has 3/);
  assert.match(error("2d", f, "f+1"), /is a function/);
});

test("optimizers and paths", () => {
  const f = "f(x,y)=x^2+4y^2";
  const path = run("2d", f, `P=${fn("descent", "f", "[[4],[2]]", "0.1", "30")}`)[1];
  assert.equal(path.plots[0].type, "path");
  assert.equal(path.plots[0].points.length, 31);
  assert.deepEqual(path.plots[0].points[0], [4, 2]);
  close(path.plots[0].points[1][0], 3.2);
  close(path.plots[0].points[1][1], 0.4);
  const lifted = run("3d", f, `P=${fn("adam", "f", "[[4],[2]]", "0.2", "10")}`, fn("path", "P", "f"))[2].plots[0];
  assert.equal(lifted.type, "path3");
  assert.equal(lifted.points.length, 81);
  for (const [x, y, z] of lifted.points) close(z, x * x + 4 * y * y, 1e-9);
  const spiral = run("2d", "R=[[0,-1],[1,0]]", "F(p)=Rp", `P=${fn("iterate", "F", "[[1],[0]]", "4")}`, `${fn("len", "P")}`, "P[5]");
  assert.deepEqual(spiral[2].plots[0].points.map((p) => p.map((v) => v + 0)), [[1, 0], [0, 1], [-1, 0], [0, -1], [1, 0]]);
  assert.equal(spiral[3].value, "5");
  assert.equal(spiral[4].value, "\\begin{bmatrix}1\\\\ 0\\end{bmatrix}");
  // Momentum by hand: the state holds the velocity too, and the path takes the first two numbers
  const own = run("2d", f, "G(s)=[[s[1]-s[3]],[s[2]-s[4]],[0.5s[3]+0.2s[1]],[0.5s[4]+0.8s[2]]]", fn("path", fn("iterate", "G", "[[4],[2],[0],[0]]", "20")))[2];
  assert.equal(own.plots[0].points.length, 21);
  assert.equal(value("h(x)=\\frac{x+\\frac{2}{x}}{2}", `${fn("iterate", "h", "1", "6")}[7]`), "1.414213562");
  assert.deepEqual(plot("2d", fn("arrow", "[[1],[2]]", "[[3],[4]]")), { type: "arrow", from: [1, 2], to: [3, 4] });
  assert.deepEqual(plot("3d", fn("arrow", "[[1],[2],[0]]", "[[3],[4],[0]]")), { type: "arrow3", from: [1, 2, 0], to: [3, 4, 0] });
  assert.match(error("2d", f, fn("descent", "f", "[[4],[2]]", "0.1")), /Write descent\(f, p, rate, steps\)/);
});

test("factorizations in formulas", () => {
  const A = "A=[[4,1],[1,3]]";
  assert.equal(value(A, "\\sqrt{A}\\sqrt{A}"), "\\begin{bmatrix}4 & 1\\\\ 1 & 3\\end{bmatrix}");
  assert.equal(value(A, "e^{\\ln(A)}"), "\\begin{bmatrix}4 & 1\\\\ 1 & 3\\end{bmatrix}");
  assert.equal(value(A, "A^{-\\frac{1}{2}}AA^{-\\frac{1}{2}}"), "\\begin{bmatrix}1 & 0\\\\ 0 & 1\\end{bmatrix}");
  assert.equal(value(A, `L=${fn("cholesky", "A")}`, "LL^T"), "\\begin{bmatrix}4 & 1\\\\ 1 & 3\\end{bmatrix}");
  assert.equal(value(A, `V=${fn("eigenvectors", "A")}`, "\\operatorname{round}((V^TAV)[1,2],6)"), "0");
  assert.equal(value(fn("singularvalues", "[[3,0],[0,-5]]")), "\\left[5,\\ 3\\right]");
  assert.equal(value(fn("cond", "[[2,0],[0,1]]")), "2");
  assert.equal(value(fn("pinv", "[[1],[1]]")), "\\begin{bmatrix}0.5 & 0.5\\end{bmatrix}");
  assert.equal(value(fn("rank", fn("lowrank", "[[1,2,3],[4,5,6],[7,8,10]]", "1"))), "1");
  assert.match(error("2d", fn("eigenvectors", "[[0,-1],[1,0]]")), /complex/);
});

test("probabilities, convolutions and heatmaps in formulas", () => {
  assert.equal(value(fn("gauss", "0", "0", "1")), "0.3989422804");
  close(plot("3d", `z=${fn("gauss", "[[x],[y]]", "[[0],[0]]", "[[1,0],[0,4]]")}`).f(0, 0), 1 / (4 * Math.PI));
  assert.equal(value(fn("entropy", "[0.5,0.5]")), "0.6931471806");
  assert.equal(value(fn("kl", "[0.5,0.5]", "[0.5,0.5]")), "0");
  assert.equal(value("k=2", "l=3", "kl"), "6");
  assert.equal(value("k=2", "l=3", "\\operatorname{kl}"), "6");  // what the editor makes of the two letters
  assert.equal(value(fn("crossentropy", "[[1,0],[0,1]]", "[[0.5,0.5],[0.5,0.5]]")), "\\begin{bmatrix}0.693147\\\\ 0.693147\\end{bmatrix}");
  assert.equal(value(fn("conv", "[1,2,3,4]", "[1,-1]")), "\\left[-1,\\ -1,\\ -1\\right]");
  assert.equal(value(fn("conv", "[[1,2,3],[4,5,6],[7,8,9]]", "[[1,0],[0,1]]")), "\\begin{bmatrix}6 & 8\\\\ 12 & 14\\end{bmatrix}");
  assert.equal(value(fn("randn", "2", "3", "1")), value(fn("randn", "2", "3")));
  assert.deepEqual(plot("2d", fn("heatmap", "[[1,2],[3,4]]")), { type: "heatmap", rows: 2, columns: 2, at: [0, 0], values: [1, 2, 3, 4] });
  assert.match(error("3d", fn("heatmap", "[[1,2],[3,4]]")), /2D/);
});

test("lines where a function has a value", () => {
  const rows = run("2d", "f(x,y)=x^2+y^2", "f(x,y)=[1,4]", "f(x,y)=x");
  assert.deepEqual(rows[1].plots.map(({ type }) => type), ["implicit", "implicit"]);
  close(rows[1].plots[1].f(0, 2), 0);
  assert.match(rows[2].error, /defined twice/);
  assert.equal(run("3d", "f(x,y)=x^2+y^2", "f(x,y)=4")[1].plots[0].type, "implicit3");
});

test("where a path ends is shown when it is asked for", () => {
  const descent = fn("descent", "f", "[[4],[2]]", "0.1", "200");
  assert.equal(value("f(x,y)=x^2+4y^2", `P=${descent}`) ?? null, null);
  assert.match(value("f(x,y)=x^2+4y^2", `${descent}=`), /ldots/);
});

test("lists in matrices, and other names", () => {
  assert.equal(value("[1,2]+0", "\\begin{bmatrix}[1,2]\\\\ 3\\end{bmatrix}"), "\\left[\\begin{bmatrix}1\\\\ 3\\end{bmatrix},\\ \\begin{bmatrix}2\\\\ 3\\end{bmatrix}\\right]");
  assert.equal(run("2d", "f(x,y)=x^2+y^2", "p=\\begin{bmatrix}[1,2,3]\\\\ [1...3]\\end{bmatrix}", fn("arrow", "p", `p+${fn("grad", "f", "p")}`))[2].plots.length, 3);
  for (const name of ["pseudo\\_inv", "pinv", "pseudo_inv"]) assert.equal(value(fn(name, "[[1],[1]]")), "\\begin{bmatrix}0.5 & 0.5\\end{bmatrix}");
  assert.deepEqual(plot("2d", fn("heatmap", "[[1,2]]", "[[3],[4]]")).at, [3, 4]);
});
