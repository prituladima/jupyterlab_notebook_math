// Copyright (c) 2026 Dmytro Prytula
// SPDX-License-Identifier: MIT

import assert from "node:assert/strict";
import { test } from "node:test";
import { analyze } from "../src/engine.js";
import { withMatrices } from "../src/latex.js";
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
  assert.deepEqual(plot("3d", `v=${column(1, 2, 3)}`), { type: "vector3", to: [1, 2, 3] });
  assert.deepEqual(plot("3d", "[[1],[2],[3]]"), { type: "vector3", to: [1, 2, 3] });
  assert.deepEqual(plot("3d", "A=[[0,1,0],[1,0,0],[0,0,2]]", `A${column(1, 2, 3)}`), { type: "vector3", to: [2, 1, 6] });
  assert.deepEqual(plot("3d", column(1, 2)), { type: "vector3", to: [1, 2, 0] });
  assert.deepEqual(plot("2d", column(1, 2)), { type: "vector", to: [1, 2] });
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

test("the cross of two vectors, and of numbers", () => {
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
