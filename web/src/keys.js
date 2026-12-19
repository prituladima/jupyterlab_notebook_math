// Copyright (c) 2026 Dmytro Prytula
// SPDX-License-Identifier: MIT

// The IDE's browser on Linux reports the right character but a wrong place on the keyboard: "=" comes with the code of "/".
// MathLive goes by the code, so "=" would make a fraction. This gives each character the key it has on a US keyboard.

const PLAIN = { "`": "Backquote", "-": "Minus", "=": "Equal", "[": "BracketLeft", "]": "BracketRight", "\\": "Backslash",
  ";": "Semicolon", "'": "Quote", ",": "Comma", ".": "Period", "/": "Slash", " ": "Space" };
const SHIFTED = { "~": "Backquote", "_": "Minus", "+": "Equal", "{": "BracketLeft", "}": "BracketRight", "|": "Backslash",
  ":": "Semicolon", '"': "Quote", "<": "Comma", ">": "Period", "?": "Slash",
  ...Object.fromEntries([...")!@#$%^&*("].map((c, i) => [c, `Digit${i}`])) };

/** The key and the state of Shift that make a character on a US keyboard; null for keys without a character. */
export function usKey(key) {
  if (key.length !== 1) return null;
  if (/[a-z]/i.test(key)) return { code: `Key${key.toUpperCase()}`, shift: null };
  if (/\d/.test(key)) return { code: `Digit${key}`, shift: false };
  if (PLAIN[key]) return { code: PLAIN[key], shift: key === " " ? null : false };
  return { code: SHIFTED[key] ?? "", shift: SHIFTED[key] ? true : null };
}

const isMac = /^Mac/.test(globalThis.navigator?.platform ?? "");

/** On a Mac, Option writes characters, such as "[" and "|" on a German keyboard; for MathLive it would be a shortcut. */
export const isWrittenWithOption = (event, mac = isMac) => mac && event.altKey && !event.ctrlKey && !event.metaKey && event.key.length === 1;

function correct(event) {
  const set = (name, value) => Object.defineProperty(event, name, { value });
  const us = usKey(event.key);
  if (!us) {
    if (event.code !== event.key) set("code", /^(Arrow|Enter$|Backspace$|Delete$|Tab$|Escape$|Home$|End$|Page)/.test(event.key) ? event.key : "");
    return;
  }
  set("code", us.code);
  if (event.getModifierState("AltGraph")) {  // how "{" is typed on many keyboards
    set("altKey", false);
    set("ctrlKey", false);
  }
  if (isWrittenWithOption(event)) set("altKey", false);
  if (us.shift !== null && !event.ctrlKey && !event.metaKey && !event.altKey) set("shiftKey", us.shift);
}

/** Has to run before anything else listens to keys. isFor (event) tells which ones need it. */
export function correctKeys(isFor = () => true) {
  for (const type of ["keydown", "keypress", "keyup"]) window.addEventListener(type, (event) => { if (isFor(event)) correct(event); }, true);
}
