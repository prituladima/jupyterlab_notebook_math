// Copyright (c) 2026 Dmytro Prytula
// SPDX-License-Identifier: MIT

// A scene that shows what a function does, for each of them: in the help of the editor, and as notebooks in examples/functions.
import { COLORS, emptyScene } from "./scene.js";

const [RED, BLUE, GREEN, PURPLE, ORANGE, GREY] = COLORS;
const of = (name, ...args) => `\\operatorname{${name}}\\left(${args.join(",")}\\right)`;
const matrix = (...rows) => `\\begin{bmatrix}${rows.map((row) => [].concat(row).join(" & ")).join("\\\\ ")}\\end{bmatrix}`;
const note = (text) => ({ type: "note", text });
const row = (latex, color = GREY, more = {}) => ({ type: "math", latex, color, ...more });
const hidden = (latex) => row(latex, GREY, { hidden: true });
const clear = (latex, color) => row(latex, color, { seeThrough: true });
const slider = (name, value, min, max, step) => row(`${name}=${value}`, GREY, { slider: { min, max, step } });
const turn = (latex, color, to = 2 * Math.PI) => row(latex, color, { ranges: { t: [0, to] } });

/** x and y are in the middle, w from the left to the right; ratio is how much taller a unit of y is. */
const plane = (x, y, w, ...rows) => ({ ...emptyScene(), mode: "2d", view: { x, y, w, ratio: 1, aspect: 0.6875 }, rows });
const stretched = (ratio, scene) => ({ ...scene, view: { ...scene.view, ratio } });
const space = (limits, ...rows) => ({ ...emptyScene(), mode: "3d", view3: { ...emptyScene().view3, ...limits }, rows });
const CIRCLE = matrix("\\cos t", "\\sin t");
const [FIRST, SECOND] = [matrix("1", "0"), matrix("0", "1")];
const VALLEY = "f\\left(x,y\\right)=\\frac{x^2}{20}+y^2";
const LEVELS = row("f\\left(x,y\\right)=\\left[0.2,1,3,6,10,15\\right]");
const START = hidden(`p=${matrix("-9", "4")}`);

/** [what it belongs to, name, scene] */
export const EXAMPLES = [
  ["activations", "relu", plane(0, 1.5, 9, note("A bend at 0; a moves it, k makes it steeper"), row(`y=${of("relu", "x")}`, RED), slider("a", 1, -3, 3, 0.1), slider("k", 2, 0, 4, 0.1), row(`y=${of("relu", "k\\left(x-a\\right)")}`, BLUE))],
  ["activations", "sigmoid", stretched(3, plane(0, 0.5, 14, note("From 0 to 1; its derivative vanishes on both sides"), slider("k", 1, 0.2, 6, 0.1), row(`y=${of("sigmoid", "kx")}`, RED), row(`\\frac{d}{dx}${of("sigmoid", "kx")}`, BLUE)))],
  ["activations", "gelu", plane(0, 1, 8, note("x times the chance that a normal number is smaller than x"), row(`y=${of("gelu", "x")}`, RED), row(`y=${of("relu", "x")}`, GREY), row(`y=x\\int_{-\\infty}^{x}${of("gauss", "t", "0", "1")}dt`, GREEN, { hidden: true }), row(`\\frac{d}{dx}${of("gelu", "x")}`, BLUE))],
  ["activations", "silu", plane(0, 1, 8, note("x times sigmoid(x), also called swish; a large k makes it relu"), slider("k", 1, 0.2, 10, 0.1), row(`y=\\frac{${of("silu", "kx")}}{k}`, RED), row(`y=${of("relu", "x")}`, GREY))],
  ["activations", "softplus", plane(0, 1.2, 8, note("A smooth relu; its derivative is the sigmoid"), slider("k", 1, 0.3, 10, 0.1), row(`y=\\frac{${of("softplus", "kx")}}{k}`, RED), row(`y=${of("relu", "x")}`, GREY), row(`\\frac{d}{dx}\\frac{${of("softplus", "kx")}}{k}`, BLUE))],
  ["activations", "softmax", space({ turn: -0.6, tilt: 0.5, x: [-5, 5], y: [-5, 5], z: [0, 1.2] }, note("The three parts of softmax([x, y, 0]); k is the temperature"), slider("k", 1, 0.1, 5, 0.1),
    clear(`z=${of("softmax", "\\left[x,y,0\\right]", "k")}\\left[1\\right]`, RED), clear(`z=${of("softmax", "\\left[x,y,0\\right]", "k")}\\left[2\\right]`, BLUE), clear(`z=${of("softmax", "\\left[x,y,0\\right]", "k")}\\left[3\\right]`, GREEN))],
  ["activations", "logsumexp", space({ turn: -0.9, tilt: 0.35, x: [-5, 5], y: [-5, 5], z: [-5, 8] }, note("A smooth maximum: it is above, and close to it where one number is much larger"), slider("k", 1, 0.1, 3, 0.1),
    clear(`z=k${of("logsumexp", "\\left[\\frac{x}{k},\\frac{y}{k}\\right]")}`, RED), clear("z=\\max\\left(x,y\\right)", BLUE))],
  ["activations", "odot", plane(9, 2, 23, note("Entry by entry: A, a mask M, and both multiplied"), row(`A=${matrix([4, -2, 3, 1], [1, 5, -3, 2], [-2, 2, 4, -1], [3, 1, -1, 5])}`), row(`M=${matrix([1, 0, 0, 0], [1, 1, 0, 0], [1, 1, 1, 0], [1, 1, 1, 1])}`),
    row(of("heatmap", "A"), BLUE), row(of("heatmap", "M", matrix("6", "0")), GREY), row(of("heatmap", "A\\odot M", matrix("12", "0")), BLUE))],

  ["derivatives", "grad", plane(0, 0, 9, note("The gradient is at right angles to the lines of equal height, and points uphill"), hidden("f\\left(x,y\\right)=x^2-y^2+xy"), row("f\\left(x,y\\right)=\\left[-8,-4,-1,1,4,8\\right]"), hidden("k=\\left[0...11\\right]"),
    slider("a", 2, 0.5, 3.5, 0.1), hidden(`P=a${matrix("\\cos\\frac{k\\pi}{6}", "\\sin\\frac{k\\pi}{6}")}`), row(of("arrow", "P", "P+\\frac{\\nabla f\\left(P\\right)}{6}"), RED))],
  ["derivatives", "hessian", space({ turn: -0.7, tilt: 0.45, x: [-3, 3], y: [-3, 3], z: [-2, 6] }, note("With the gradient and the Hessian matrix, f is close to a parabola around p"), clear("f\\left(x,y\\right)=\\cos x+\\frac{y^2}{4}+1", BLUE), slider("a", 1, -3, 3, 0.1), slider("b", -1, -3, 3, 0.1),
    hidden(`p=${matrix("a", "b")}`), row(`H=${of("hessian", "f", "p")}`), hidden(`g=${of("grad", "f", "p")}`), hidden(`D\\left(x,y\\right)=${matrix("x-a", "y-b")}`),
    clear("z=f\\left(a,b\\right)+g^TD\\left(x,y\\right)+\\frac{D\\left(x,y\\right)^THD\\left(x,y\\right)}{2}", RED), row("\\left(a,b,f\\left(a,b\\right)\\right)", ORANGE))],
  ["derivatives", "jacobian", plane(1.4, 1.4, 5.2, note("How a small step in each direction moves F: the columns of J touch the curves"), hidden(`F\\left(a,b\\right)=${matrix("a\\cos b", "a\\sin b")}`), slider("a", 2, 0.5, 3, 0.1), slider("b", 0.8, 0, 1.5, 0.05), row(`J=${of("jacobian", "F", matrix("a", "b"))}`),
    turn("F\\left(t,b\\right)", BLUE, 4), turn("F\\left(a,t\\right)", GREEN, 1.6), row(of("arrow", "F\\left(a,b\\right)", `F\\left(a,b\\right)+J${FIRST}`), RED), row(of("arrow", "F\\left(a,b\\right)", `F\\left(a,b\\right)+\\frac{J}{2}${SECOND}`), ORANGE))],

  ["optimizers", "descent", plane(-1, 0, 20, note("Steps against the gradient; above a rate of 1 it flies away"), hidden(VALLEY), LEVELS, START, slider("h", 0.9, 0.01, 1.05, 0.01), row(of("descent", "f", "p", "h", "60"), RED))],
  ["optimizers", "momentum", plane(-1, 0, 20, note("It keeps a part b of its speed; with b = 0 it is plain descent"), hidden(VALLEY), LEVELS, START, slider("b", 0.8, 0, 0.98, 0.01), row(of("momentum", "f", "p", "0.2", "b", "60"), BLUE))],
  ["optimizers", "adam", plane(0, 1, 5.5, note("Adam in the valley of Rosenbrock, beside plain descent; the minimum is (1, 1)"), hidden("f\\left(x,y\\right)=\\left(1-x\\right)^2+10\\left(y-x^2\\right)^2"), row("f\\left(x,y\\right)=\\left[0.1,1,4,15,50\\right]"), hidden(`p=${matrix("-1.8", "0.5")}`), slider("h", 0.5, 0.01, 1, 0.01),
    row(of("adam", "f", "p", "h", "150"), GREEN), row(of("descent", "f", "p", "0.01", "150"), RED))],
  ["optimizers", "iterate", plane(0, 0, 12, note("Any rule, again and again: here a turn by a, and a bit smaller each time"), slider("a", 0.5, 0, 3.14, 0.01), slider("k", 0.96, 0.8, 1, 0.01), hidden(`R=${matrix(["\\cos a", "-\\sin a"], ["\\sin a", "\\cos a"])}`), hidden("F\\left(p\\right)=kRp"), row(of("iterate", "F", matrix("5", "0"), "60"), PURPLE))],

  ["drawing", "path", space({ turn: -0.75, tilt: 0.62, x: [-5, 5], y: [-5, 5], z: [-1, 8] }, note("path(P, f) puts the steps on the surface z = f(x, y)"), clear("f\\left(x,y\\right)=\\frac{x^2}{8}+\\frac{y^2}{2}+\\frac{\\sin2x}{2}", BLUE), slider("h", 0.1, 0.01, 0.5, 0.01), hidden(`P=${of("momentum", "f", matrix("4.5", "3.5"), "h", "0.85", "80")}`), row(of("path", "P", "f"), RED))],
  ["drawing", "arrow", space({ turn: -0.95, tilt: 0.42, scale: 0.9, x: [0, 5], y: [0, 5], z: [0, 5] }, note("From one place to another; a matrix alone is an arrow from the origin"), row(`a=${matrix("4", "1", "1")}`, RED), row(`b=${matrix("1", "4", "3")}`, BLUE), row(of("arrow", "a", "b"), GREEN), row("b-a"), row(`${of("len", of("arrow", "a", "b"))}`))],
  ["drawing", "heatmap", plane(5, 5, 16, note("How similar the rows of X are: the first row and column are at the top left"), slider("s", 1, 1, 20, 1), hidden(`X=${of("randn", "10", "20", "s")}`), row(of("heatmap", "\\frac{XX^T}{20}"), BLUE))],
  ["drawing", "contour lines", plane(0, 0, 11, note("f(x, y) = a list: the lines where f has these values"), hidden("f\\left(x,y\\right)=\\sin x+\\cos y+\\frac{xy}{10}"), slider("k", 0, -2, 2, 0.05), row("f\\left(x,y\\right)=\\left[-1.5,-1,-0.5,0,0.5,1,1.5\\right]", BLUE), row("f\\left(x,y\\right)=k", RED))],

  ["matrices", "svd", plane(0, 0, 11, note("A makes an ellipse of the circle: its axes are the columns of U, as long as the singular values"), row(`A=${matrix(["2", "1.5"], ["0.5", "2"])}`), row(`U,S,V=${of("svd", "A")}`), turn(CIRCLE, GREY), turn(`A${CIRCLE}`, BLUE),
    row(`V${FIRST}`, ORANGE), row(`V${SECOND}`, GREEN), row(`US${FIRST}`, ORANGE), row(`US${SECOND}`, GREEN))],
  ["matrices", "singularvalues", plane(3.5, 2, 10, note("The singular values, one after the other"), hidden(`A=${matrix([2, 1, 0, 1, 0, 1], [1, 3, 1, 0, 1, 0], [0, 1, 1, 1, 0, 0], [1, 0, 1, 2, 1, 1], [0, 1, 0, 1, 1, 0], [1, 0, 0, 1, 0, 1])}`), row(`s=${of("singularvalues", "A")}`), hidden("k=\\left[1...6\\right]"), row(of("segment", matrix("k", "0"), matrix("k", "s")), BLUE), row("\\left(k,s\\right)", RED))],
  ["matrices", "lowrank", plane(9.5, 3, 25, note("A, the closest matrix of rank k, and what is missing"), hidden(`A=${of("randn", "6", "6", "5")}`), slider("k", 2, 0, 6, 1), hidden(`B=${of("lowrank", "A", "k")}`), row(of("heatmap", "A"), BLUE), row(of("heatmap", "B", matrix("7", "0")), BLUE), row(of("heatmap", "A-B", matrix("14", "0")), BLUE), row("\\Vert A-B\\Vert_F"))],
  ["matrices", "eigenvectors", plane(0, 0, 11, note("A only stretches the arrows along the columns of V; all others turn too"), row(`A=${matrix(["2.2", "1"], ["1", "0.9"])}`), row(`V=${of("eigenvectors", "A")}`), row("\\operatorname{eigenvalues}\\left(A\\right)"), turn(CIRCLE, GREY), turn(`A${CIRCLE}`, BLUE), row(`AV${FIRST}`, ORANGE), row(`AV${SECOND}`, RED), row(`V${FIRST}`, GREEN), row(`V${SECOND}`, GREEN))],
  ["matrices", "qr", space({ turn: -0.8, tilt: 0.45, x: [-1, 3], y: [-1, 3], z: [-1, 3] }, note("The columns of A, and the columns of Q: of length 1 and at right angles"), row(`A=${matrix([2.5, 1, 0.5], [0.5, 2.5, 1], [0.5, 0.5, 2.5])}`), row(`Q,R=${of("qr", "A")}`), hidden(`I=\\left[${matrix(1, 0, 0)},${matrix(0, 1, 0)},${matrix(0, 0, 1)}\\right]`), row("AI", BLUE), row("QI", RED))],
  ["matrices", "cholesky", plane(0, 0, 11, note("L turns round noise into noise with the covariance C"), slider("c", 1.2, -1.7, 1.7, 0.1), row(`C=${matrix(["2", "c"], ["c", "1.5"])}`), row(`L=${of("cholesky", "C")}`), hidden(`X=L${of("randn", "2", "500", "1")}`), row("\\left(X\\left[1\\right],X\\left[2\\right]\\right)", BLUE), turn(`2L${CIRCLE}`, RED))],
  ["matrices", "pseudo_inv", plane(3, 2.7, 9, note("The line with the least squares: w = pseudo_inv(X) y, also when X has no inverse"), row(`X=${matrix([1, 0], [1, 1], [1, 2], [1, 3], [1, 4], [1, 5])}`), row(`Y=${matrix("1", "1.4", "2.9", "2.6", "4.2", "4.1")}`), row(`w=${of("pseudo\\_inv", "X")}Y`, GREY, { hidden: true }), row("y=w\\left[1\\right]+w\\left[2\\right]x", RED),
    hidden(`a=${of("transpose", "X")}\\left[2\\right]`), hidden(`b=${of("transpose", "Y")}\\left[1\\right]`), row("\\left(a,b\\right)", BLUE), row(of("segment", matrix("a", "b"), matrix("a", "w\\left[1\\right]+w\\left[2\\right]a")), ORANGE))],
  ["matrices", "cond", plane(0, 0, 9, note("How flat the ellipse is: the longest axis divided by the shortest"), slider("c", 0.7, -0.98, 0.98, 0.01), row(`A=${matrix(["1.5", "1.5c"], ["1.5c", "1.5"])}`), turn(`A${CIRCLE}`, BLUE), row(of("cond", "A")), row(`U,S,V=${of("svd", "A")}`), row(`US${FIRST}`, RED), row(`US${SECOND}`, GREEN))],
  ["matrices", "sqrt of a matrix", plane(0, 0.8, 9, note("sqrt(A) is half of the way: done twice it is A"), row(`A=${matrix(["1", "-2"], ["2", "1"])}`), row("B=\\sqrt{A}"), row("BB"), hidden(`p=${matrix("1.6", "0")}`), turn("A^tp", GREY, 1), row("1p", BLUE), row("Bp", ORANGE), row("BBp", RED))],
  ["matrices", "ln of a matrix", plane(0, 0.8, 9, note("e to the power of t ln(A) leads from p to Ap without a jump"), row(`A=${matrix(["-1", "-1"], ["1", "-1"])}`), row("L=\\ln\\left(A\\right)"), hidden(`p=${matrix("2.5", "0")}`), turn("e^{Lt}p", GREY, 1), slider("k", 0.5, 0, 1, 0.01), row("1p", BLUE), row("e^{kL}p", ORANGE), row("Ap", RED))],
  ["matrices", "whitening", plane(0, 0, 13, note("C^(-1/2) makes round noise of noise with the covariance C"), row(`C=${matrix(["4", "2.5"], ["2.5", "2"])}`), hidden(`X=\\sqrt{C}${of("randn", "2", "400", "3")}`), hidden("Z=C^{-\\frac{1}{2}}X"), row("\\left(X\\left[1\\right],X\\left[2\\right]\\right)", BLUE), row("\\left(Z\\left[1\\right],Z\\left[2\\right]\\right)", RED), turn(`2${CIRCLE}`, GREY))],

  ["probability", "randn", plane(0, 0, 11, note("Normal noise: the same seed s gives the same numbers"), slider("s", 1, 1, 30, 1), hidden(`X=${of("randn", "2", "600", "s")}`), row("\\left(X\\left[1\\right],X\\left[2\\right]\\right)", BLUE), turn(CIRCLE, RED), turn(`2${CIRCLE}`, RED), turn(`3${CIRCLE}`, RED))],
  ["probability", "gauss", stretched(9, plane(0, 0.35, 12, note("gauss(x, mean, variance); the area is 1, and 0.68 of it is within one deviation"), slider("m", 1, -4, 4, 0.1), slider("v", 1.5, 0.2, 9, 0.1), row(`y=${of("gauss", "x", "m", "v")}`, BLUE), row(`0\\le y\\le${of("gauss", "x", "m", "v")}\\left\\{m-\\sqrt{v}\\le x\\le m+\\sqrt{v}\\right\\}`, BLUE), row(`\\int_{m-\\sqrt{v}}^{m+\\sqrt{v}}${of("gauss", "x", "m", "v")}dx`)))],
  ["probability", "entropy", stretched(1, plane(0.5, 0.35, 1.5, note("Of a coin that shows heads with the chance x: the most for a fair one"), row(`y=${of("entropy", "\\left[x,1-x\\right]")}`, BLUE), slider("a", 0.2, 0, 1, 0.01), row(`\\left(a,${of("entropy", "\\left[a,1-a\\right]")}\\right)`, RED), row("\\ln2")))],
  ["probability", "crossentropy", stretched(0.4, plane(0.5, 1.2, 1.6, note("The loss for a prediction x when the truth is p: the least, at x = p, is the entropy of p"), slider("p", 0.3, 0, 1, 0.01), hidden("P=\\left[p,1-p\\right]"), row(`y=${of("crossentropy", "P", "\\left[x,1-x\\right]")}`, RED), row(`\\left(p,${of("entropy", "P")}\\right)`, BLUE), row(`y=${of("entropy", "P")}`, GREY)))],
  ["probability", "kl", stretched(0.4, plane(0.5, 0.8, 1.6, note("Two directions, two losses: both are 0 only at x = p"), slider("p", 0.3, 0.01, 0.99, 0.01), hidden("P=\\left[p,1-p\\right]"), row(`y=${of("kl", "P", "\\left[x,1-x\\right]")}`, RED), row(`y=${of("kl", "\\left[x,1-x\\right]", "P")}`, BLUE), row("\\left(p,0\\right)", GREY)))],

  ["convolution", "conv", plane(11, 4, 27, note("A picture, a kernel, and the result: blue where the numbers grow from left to right, red where they fall"), hidden(`A=${matrix(...Array.from({ length: 8 }, (_, i) => Array.from({ length: 8 }, (_, j) => i > 0 && i < 7 && j > 1 && j < 6 ? 1 : 0)))}`), row(`K=${matrix([-1, 0, 1], [-1, 0, 1], [-1, 0, 1])}`),
    row(of("heatmap", "A"), GREY), row(of("heatmap", "K", matrix("10", "2.5")), BLUE), row(of("heatmap", of("conv", "A", "K"), matrix("15", "1")), BLUE))],
];
