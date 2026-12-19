// Copyright (c) 2026 Dmytro Prytula
// SPDX-License-Identifier: MIT

import { darkPictureIn } from "../web/src/png.js";
import { cellText } from "./cell-text.js";

const pictureName = "Math";
const picture = `![${pictureName}](attachment:math.png)`;
const plugin = "jetbrains_notebook_math_WYSIWYG";
/** The caption as any version has written it; the first one had the name WYSWYG. */
const ANY_CAPTION = /<sub>Use the \[jetbrains_notebook_math_WYSI?WYG\]\([^)\s]*\) plugin to edit this math[^<\n]*<\/sub>/;

export const kind = {
  name: "jupyterlab-notebook-math",
  description: "Formulas that look like formulas while you type them, with 2D and 3D graphs, in the cells of a Jupyter notebook.",
  label: "Math",
  article: "a",
  /** What the page adds to its window, see web/src/main.js. */
  global: "math",
  height: 480,
  emptyHeight: 140,
  attachment: "math.png",
  picture,
  pictureName,
  /** Pictures of 3D graphs have one for dark themes in them. */
  darkPictureIn,
  isOutdated: (png, scene) => scene.startsWith("mode: 3d") && (!png || !darkPictureIn(png)),
  text: cellText({
    start: "<!-- math-cell",
    isText: (scene) => scene.startsWith("mode: "),
    picture,
    caption: `<sub>Use the [${plugin}](https://github.com/prituladima/${plugin}) plugin to edit this math. It is free and open source.</sub>`,
    restAfter(text, end, isEmpty) {
      const caption = ANY_CAPTION.exec(text.slice(end));
      return caption ? text.slice(end + caption.index + caption[0].length) : isEmpty ? text.slice(end) : "";
    },
  }),
};
