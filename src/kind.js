// Copyright (c) 2026 Dmytro Prytula
// SPDX-License-Identifier: MIT

import { withDarkColors } from "../web/src/gif.js";
import { darkPictureIn, toBase64, toBytes } from "../web/src/png.js";
import { cellText } from "./cell-text.js";

const pictureName = "Math";
const picture = `![${pictureName}](attachment:math.png)`;
const plugin = "jetbrains_notebook_math_WYSIWYG";
/** The caption as any version has written it; the first one had the name WYSWYG. */
const ANY_CAPTION = /<sub>Use the (?:\[jetbrains_notebook_math_WYSI?WYG\]|\[JetBrains\]\([^)\s]*\) or \[JupyterLab\])\([^)\s]*\) plugin to edit this math[^<\n]*<\/sub>/;

export const kind = {
  name: "jupyterlab-notebook-math",
  description: "Formulas that look like formulas while you type them, with 2D and 3D graphs, in the cells of a Jupyter notebook.",
  label: "Math",
  article: "a",
  /** What the page adds to its window, see web/src/main.js. */
  global: "math",
  /** How the address of the plugin for JetBrains IDEs begins, in any version of the line below the picture. */
  home: "https://github.com/prituladima/jetbrains_notebook_math",
  height: 480,
  emptyHeight: 140,
  attachment: "math.png",
  picture,
  pictureName,
  /** The same as in web/src/picture.js. */
  animationScale: 1.5,
  /** Pictures of 3D graphs have one for dark themes in them. Returns its address, or null. */
  darkPictureIn(data) {
    if (data["image/gif"]) {
      const gif = withDarkColors(toBytes(data["image/gif"]));
      return gif && `data:image/gif;base64,${toBase64(gif)}`;
    }
    const jpeg = data["image/png"] && darkPictureIn(data["image/png"]);
    return jpeg ? `data:image/jpeg;base64,${jpeg}` : null;
  },
  /** Also when the notebook was closed before an animation was finished. */
  isOutdated(data, scene) {
    if (/^ {2}playing: yes$/m.test(scene)) return !data["image/gif"];
    return scene.startsWith("mode: 3d") && !this.darkPictureIn(data);
  },
  text: cellText({
    start: "<!-- math-cell",
    isText: (scene) => scene.startsWith("mode: "),
    picture,
    caption: `<sub>Use the [JetBrains](https://github.com/prituladima/${plugin}) or [JupyterLab](https://github.com/prituladima/jupyterlab_notebook_math) plugin to edit this math. It is free and open source.</sub>`,
    restAfter(text, end, isEmpty) {
      const caption = ANY_CAPTION.exec(text.slice(end));
      return caption ? text.slice(end + caption.index + caption[0].length) : isEmpty ? text.slice(end) : "";
    },
  }),
};
