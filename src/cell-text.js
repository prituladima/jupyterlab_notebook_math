// Copyright (c) 2026 Dmytro Prytula
// SPDX-License-Identifier: MIT

// A scene as the text of a Markdown cell, exactly as the plugin for JetBrains IDEs writes it:
//
//   <!-- start
//   (the scene)
//   -->
//   (what other notebook viewers show: a picture, or formulas)
//
//   (which plugin edits it)

const END = "-->";
/** Notebooks come from anywhere; a few KB of text must not unpack into gigabytes. */
const MAX_SCENE_BYTES = 64 * 1024 * 1024;

/**
 * @param start     how the cell begins, "<!-- name"
 * @param isText    (scene) whether it is a scene as text, and not one that an old version has packed
 * @param picture   the Markdown of the picture
 * @param caption   the line under it
 * @param restAfter (text, end, isEmpty) what the user has written after the scene that ends at end
 */
export function cellText({ start, isText, picture, caption, restAfter }) {
  const empty = `${start} ${END}`;

  /** From where to where the scene is in a cell's text; null when the cell has none. */
  const place = (text) => {
    const begin = text.length - text.trimStart().length;
    if (!text.startsWith(start, begin)) return null;
    const from = begin + start.length;
    const to = text.indexOf(END, from);
    return /\s/.test(text[from] ?? "") && to >= 0 ? [from, to] : null;
  };

  return {
    empty,
    isScene: (text) => place(text) !== null,

    /** The scene in a cell's text: "" for an empty one, null when there is none. The page reads it, and may find it broken. */
    async sceneIn(text) {
      const found = place(text);
      if (!found) return null;
      const content = text.slice(...found).trim();
      return content === "" || isText(content) ? content : unpack(content);
    },

    /** The cell's text with another scene, "" for an empty one. markdown is what other viewers show, null for the picture. */
    withScene(text, scene, markdown = null) {
      const found = place(text);
      const rest = found ? restAfter(text, found[1] + END.length, text.slice(...found).trim() === "") : "";
      if (!scene) return empty + rest;
      if (scene.includes(END)) throw new Error("The scene would end its comment");  // the page never writes this
      const shown = markdown === null ? picture : markdown.replace(/^(\s*)#/gm, "$1\\#");  // a line that would start another cell in an IDE
      return `${start}\n${scene}\n${END}\n${shown}\n\n${caption}${rest}`;
    },
  };
}

/** Base64 of zlib, as versions of the IDE plugins before 0.3 and 0.5 wrote it; null for anything else. */
async function unpack(data) {
  try {
    const bytes = Uint8Array.from(atob(data.replace(/\s/g, "")), (c) => c.charCodeAt(0));
    const reader = new Blob([bytes]).stream().pipeThrough(new DecompressionStream("deflate")).getReader();
    const decoder = new TextDecoder();
    let text = "";
    for (let size = 0; ;) {
      const { done, value } = await reader.read();
      if (done) return text + decoder.decode();
      size += value.length;
      if (size > MAX_SCENE_BYTES) return null;
      text += decoder.decode(value, { stream: true });
    }
  }
  catch {
    return null;
  }
}
