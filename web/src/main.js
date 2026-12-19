// Copyright (c) 2026 Dmytro Prytula
// SPDX-License-Identifier: MIT

// The page inside the IDE's browser. One page serves all Math cells of a notebook, one at a time.
//
// The IDE calls window.math.*; the page answers with window.sendToIde(JSON):
//   {type: "ready"}                                the page has loaded
//   {type: "changed", id, scene, empty, markdown}  the scene was edited; scene is the text to store, markdown what other
//                                                  notebook viewers show, null for the picture
//   {type: "picture", id, png}                     Base64 PNG of the scene, null when it is empty
//   {type: "height", id, height}                   the height the editor needs, null when it fills what it gets
//   {type: "done", id}                             the user finished with the keyboard
//   {type: "broken", id, problem}                  the text of the scene cannot be read, so nothing was opened
//   {type: "copy", id, text}                       text for the clipboard
//   {type: "option", id, name, value}              the user changed a setting that is for all scenes
import "./style.css";
import { Editor } from "./editor.js";
import { correctKeys } from "./keys.js";
import { renderPicture } from "./picture.js";
import { evaluateScene, isEmpty, markdownOf, parseScene, storeScene } from "./scene.js";

const SAVE_DELAY_MS = 250;
/** Drawing the picture takes longer than storing the text: it waits until the user has paused. */
const PICTURE_DELAY_MS = 700;

correctKeys();

const send = (message) => window.sendToIde(JSON.stringify(message));
const root = document.getElementById("root");

/** The user's settings for all scenes, see Editor. */
const options = window.ideOptions ?? {};

/** The open scene: {id, editor, timer, saved, height}, or null. */
let open = null;

function sendPicture(id, scene) {
  renderPicture(scene).then((png) => send({ type: "picture", id, png }), (error) => console.error("Cannot draw the picture", error));
}

/** The picture that is still to be drawn: {id, text, timer}, or null. */
let duePicture = null;

function drawDuePicture() {
  if (!duePicture) return;
  const { id, text, timer } = duePicture;
  clearTimeout(timer);
  duePicture = null;
  sendPicture(id, parseScene(text));
}

function waitWithPicture(id, text) {
  clearTimeout(duePicture?.timer);
  const draw = () => {
    if (open?.editor?.isMoving) duePicture.timer = setTimeout(draw, PICTURE_DELAY_MS);
    else drawDuePicture();
  };
  duePicture = { id, text, timer: setTimeout(draw, PICTURE_DELAY_MS) };
}

/** Stores the open scene; not while the graph is being moved, unless it is closed. */
function saveWhenAtRest() {
  if (open?.editor?.isMoving) open.timer = setTimeout(saveWhenAtRest, SAVE_DELAY_MS);
  else save();
}

function save() {
  if (!open) return;
  clearTimeout(open.timer);
  const { id, editor: { scene } } = open;
  const text = storeScene(scene);
  if (text === open.saved) return;
  open.saved = text;
  const empty = scene.mode === null || isEmpty(scene);
  send({ type: "changed", id, scene: text, empty, markdown: empty ? null : markdownOf(scene, evaluateScene(scene).results) });
  waitWithPicture(id, text);
}

function close() {
  if (!open) return;
  open.editor.stopAll();
  open.editor.flush();
  save();
  drawDuePicture();
  open.editor.dispose();
  open = null;
}

/** Colours are as in a light theme; style.css turns them into the IDE's. background is the IDE's, as #rrggbb. */
function setTheme({ dark, background }) {
  document.body.classList.toggle("dark", dark);
  document.documentElement.style.setProperty("--ide-background", background);
  open?.editor.graph?.draw();
}

window.math = {
  open(id, text) {
    close();
    let scene;
    try {
      scene = parseScene(text);
    }
    catch (error) {
      send({ type: "broken", id, problem: String(error.message) });
      return;
    }
    const state = { id, editor: null, timer: 0, saved: storeScene(scene), height: undefined };
    open = state;
    state.editor = new Editor(root, scene, {
      onChange() {
        clearTimeout(state.timer);
        state.timer = setTimeout(saveWhenAtRest, SAVE_DELAY_MS);
      },
      onHeight(height) {
        if (height === state.height || open !== state) return;
        state.height = height;
        send({ type: "height", id, height });
      },
      onDone: () => send({ type: "done", id }),
      onCopy: (text) => send({ type: "copy", id, text }),
      options,
      onOption: (name, value) => send({ type: "option", id, name, value }),
    });
    state.editor.focusRow(scene.rows.length - 1);
  },
  close,
  setTheme,
  picture(id, text) {
    try {
      sendPicture(id, parseScene(text));
    }
    catch (error) {
      console.error("Cannot read the scene", error.message);
    }
  },
};

setTheme(window.ideTheme);
send({ type: "ready" });
