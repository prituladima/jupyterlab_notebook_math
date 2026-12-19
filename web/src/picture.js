// Copyright (c) 2026 Dmytro Prytula
// SPDX-License-Identifier: MIT

// The picture of a scene: what the cell shows while it is not being edited, and what other notebook viewers show.
import { convertLatexToMarkup } from "mathlive";
import { hasColor, turnedAround } from "./dark.js";
import { drawPlane } from "./plot2d.js";
import { buildScene, drawSpace } from "./plot3d.js";
import { withDarkPicture } from "./png.js";
import { evaluateScene, isEmpty, valueSuffix } from "./scene.js";

/** Pixels per unit of length, so that pictures stay sharp on HiDPI screens. Same as Picture.SCALE in the IDE. */
const SCALE = 2;
const GRAPH = { width: 640, height: 440 };
const MAX_SIDE = 8192;
/** Of the picture for dark themes: a tenth of the PNG's size, and no difference can be seen. */
const JPEG_QUALITY = 0.92;

const STYLE = `
  .picture { font: 15px/1.45 system-ui, sans-serif; color: #1b1b1f; display: inline-block; box-sizing: border-box; background: #fff; }
  .picture .line { display: flex; align-items: center; gap: 10px; padding: 7px 4px; font-size: 19px; white-space: nowrap; }
  .picture .note { font-size: 15px; white-space: pre-wrap; max-width: 760px; }
  .picture .mark { flex: none; width: 11px; height: 11px; border-radius: 50%; }
  .picture.beside { padding: 6px 14px 6px 6px; }
`;

let styles = null;

/** The formula fonts as text: a picture of HTML cannot load files. */
async function loadStyles() {
  let css = await (await fetch("mathlive-static.css")).text();
  for (const [reference, file] of [...css.matchAll(/url\(([^)]+\.woff2)\)/g)]) {
    const bytes = new Uint8Array(await (await fetch(file)).arrayBuffer());
    const base64 = btoa(Array.from(bytes, (byte) => String.fromCharCode(byte)).join(""));
    css = css.replace(reference, `url(data:font/woff2;base64,${base64})`);
  }
  return css + STYLE;
}

function formulas(scene, results) {
  const box = document.createElement("div");
  box.className = scene.mode === "none" ? "picture" : "picture beside";
  scene.rows.forEach((row, i) => {
    const line = document.createElement("div");
    line.className = "line";
    if (row.type === "note") {
      if (!row.text?.trim()) return;
      line.classList.add("note");
      line.textContent = row.text;
    }
    else {
      if (!row.latex?.trim()) return;
      if (scene.mode !== "none") {
        const mark = document.createElement("span");
        mark.className = "mark";
        if (results[i].plots.length && !row.hidden) mark.dataset.color = row.color;
        line.append(mark);
      }
      const formula = document.createElement("span");
      formula.innerHTML = convertLatexToMarkup("\\displaystyle " + row.latex.replace(/\\placeholder\{\}/g, "") + valueSuffix(row, results[i]));
      line.append(formula);
    }
    box.append(line);
  });
  return box;
}

async function drawHtml(ctx, element, width, height, scale) {
  styles ??= loadStyles();
  const html = new XMLSerializer().serializeToString(element);
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${width * scale}" height="${height * scale}" viewBox="0 0 ${width} ${height}">` +
    `<foreignObject width="${width}" height="${height}"><style xmlns="http://www.w3.org/1999/xhtml">${await styles}</style>${html}</foreignObject></svg>`;
  const image = new Image();
  image.src = "data:image/svg+xml;charset=utf-8," + encodeURIComponent(svg);
  await image.decode();
  ctx.drawImage(image, 0, 0, width, height);
}

/** The scene as a PNG in Base64, null when there is nothing in it. */
export async function renderPicture(scene) {
  if (!scene.mode || isEmpty(scene)) return null;
  const { results, items } = evaluateScene(scene);
  const box = formulas(scene, results);
  const holder = document.createElement("div");
  holder.className = "measure";
  const style = document.createElement("style");
  style.textContent = STYLE;
  holder.append(style, box);
  document.body.append(holder);
  await document.fonts.ready;
  const size = box.getBoundingClientRect();
  holder.remove();

  const left = { width: Math.ceil(size.width), height: Math.ceil(size.height) };
  const { aspect = GRAPH.height / GRAPH.width } = scene.view;
  const graph = scene.mode === "none" ? { width: 0, height: 0 }
    : scene.mode === "3d" ? GRAPH : { width: GRAPH.width, height: Math.round(GRAPH.width * Math.max(0.4, Math.min(1, aspect))) };
  const width = left.width + graph.width;
  const height = Math.max(left.height, graph.height);
  const scale = Math.min(SCALE, MAX_SIDE / Math.max(width, height));
  const space = scene.mode === "3d" ? buildScene(items, scene.view3) : null;

  const draw = async (isDark) => {
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(width * scale);
    canvas.height = Math.round(height * scale);
    const ctx = canvas.getContext("2d");
    ctx.scale(scale, scale);
    ctx.fillStyle = "#fff";
    ctx.fillRect(0, 0, width, height);
    if (graph.width) {
      ctx.save();
      ctx.translate(left.width, 0);
      ctx.beginPath();
      ctx.rect(0, 0, graph.width, graph.height);
      ctx.clip();
      if (scene.mode === "2d") {
        // From where to where the axes reach is the same as in the editor.
        const view = { ...scene.view, ratio: scene.view.ratio * graph.height / graph.width / aspect };
        drawPlane(ctx, graph.width, graph.height, view, items, scene);
      }
      else drawSpace(ctx, graph.width, graph.height, scene.view3, space, { ...scene, isDark }, 4);
      ctx.restore();
      ctx.strokeStyle = "#d8d8d8";
      ctx.lineWidth = 1;
      ctx.strokeRect(left.width + 0.5, 0.5, graph.width - 1, graph.height - 1);
    }
    for (const mark of box.querySelectorAll(".mark[data-color]")) {
      const { color } = mark.dataset;
      const rgb = [1, 3, 5].map((i) => parseInt(color.slice(i, i + 2), 16));
      mark.style.background = isDark && hasColor(rgb) ? `rgb(${turnedAround(rgb).map(Math.round)})` : color;
    }
    await drawHtml(ctx, box, left.width, left.height, scale);
    return canvas;
  };

  const png = (await draw(false)).toDataURL("image/png").split(",")[1];
  if (!space) return png;
  return withDarkPicture(png, (await draw(true)).toDataURL("image/jpeg", JPEG_QUALITY).split(",")[1]);
}
