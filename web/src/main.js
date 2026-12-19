// Copyright (c) 2026 Dmytro Prytula
// SPDX-License-Identifier: MIT

// The page inside the IDE's browser. One page serves all Math cells of a notebook, one at a time.
//
// The IDE calls window.math.*; the page answers with window.sendToIde(JSON):
//   {type: "ready"}                                the page has loaded
//   {type: "changed", id, scene, empty, markdown}  the scene was edited; scene is the text to store, markdown what other
//                                                  notebook viewers show, null for the picture
//   {type: "picture", id, png, more}               Base64 PNG of the scene, null when it is empty; with more, an animation
//                                                  will follow, a GIF in png, when the scene is not open any more
//   {type: "progress", id, text}                   what the page is doing for a scene that is closed, null when it is done
//   {type: "height", id, height}                   the height the editor needs, null when it fills what it gets
//   {type: "done", id}                             the user finished with the keyboard
//   {type: "broken", id, problem}                  the text of the scene cannot be read, so nothing was opened
//   {type: "copy", id, text}                       text for the clipboard
//   {type: "option", id, name, value}              the user changed a setting that is for all scenes
import "./style.css";
import { Editor } from "./editor.js";
import { correctKeys } from "./keys.js";
import { renderAnimation, renderPicture } from "./picture.js";
import { evaluateScene, isEmpty, markdownOf, parseScene, phasesOf, storeScene } from "./scene.js";

const SAVE_DELAY_MS = 250;
/** Drawing the picture takes longer than storing the text: it waits until the user has paused. */
const PICTURE_DELAY_MS = 700;

correctKeys();

const send = (message) => window.sendToIde(JSON.stringify(message));
const root = document.getElementById("root");

/** The user's settings for all scenes, see Editor. */
const options = window.ideOptions ?? {};

/** The open scene: {id, editor, timer, saved, height, animationDue}, or null. animationDue is the text of a scene with a playing slider. */
let open = null;

/** The animations that are being made, by the id of the scene: {text, isCancelled}. */
const animations = new Map();

async function sendPicture(id, text) {
  const scene = parseScene(text);
  const isPlaying = !isEmpty(scene) && phasesOf(scene).length > 0;
  if (open?.id === id) open.animationDue = isPlaying ? text : null;
  const later = isPlaying && open?.id !== id ? sendAnimation(id, text) : null;
  try {
    send({ type: "picture", id, png: await renderPicture(scene), more: isPlaying });
  }
  catch (error) {
    console.error("Cannot draw the picture", error);
  }
  await later;
}

/** Takes some seconds, in which the user can go on. */
async function sendAnimation(id, text) {
  cancelAnimation(id);
  const job = { text, isCancelled: false };
  animations.set(id, job);
  const tell = (part) => send({ type: "progress", id, text: `Saving the animation as GIF… ${Math.floor(100 * part)}%` });
  try {
    tell(0);
    const gif = await renderAnimation(parseScene(text), { onProgress: (part) => { if (!job.isCancelled) tell(part); }, isCancelled: () => job.isCancelled });
    if (gif && !job.isCancelled) send({ type: "picture", id, png: gif });
  }
  catch (error) {
    console.error("Cannot make the animation", error);
  }
  if (job.isCancelled) return;
  animations.delete(id);
  send({ type: "progress", id, text: null });
}

/** Returns the text of the scene whose animation is not finished, or null. */
function cancelAnimation(id) {
  const job = animations.get(id);
  if (!job) return null;
  job.isCancelled = true;
  animations.delete(id);
  return job.text;
}

/** The picture that is still to be drawn: {id, text, timer}, or null. */
let duePicture = null;

function drawDuePicture() {
  if (!duePicture) return;
  const { id, text, timer } = duePicture;
  clearTimeout(timer);
  duePicture = null;
  sendPicture(id, text);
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
  const { id, editor: { stored: scene } } = open;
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
  const { id, editor, animationDue } = open;
  open = null;
  editor.dispose();
  if (duePicture) drawDuePicture();
  else if (animationDue) sendAnimation(id, animationDue);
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
    const unfinished = cancelAnimation(id);
    const state = { id, editor: null, timer: 0, saved: storeScene(scene), height: undefined, animationDue: unfinished === text ? text : null };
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
    sendPicture(id, text).catch((error) => console.error("Cannot read the scene", error.message));
  },
};

setTheme(window.ideTheme);
send({ type: "ready" });
