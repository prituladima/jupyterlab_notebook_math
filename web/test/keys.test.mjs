// Copyright (c) 2026 Dmytro Prytula
// SPDX-License-Identifier: MIT

import assert from "node:assert/strict";
import { test } from "node:test";
import { usKey, isWrittenWithOption } from "../src/keys.js";

test("characters get their place on a US keyboard", () => {
  assert.deepEqual(usKey("="), { code: "Equal", shift: false });
  assert.deepEqual(usKey("3"), { code: "Digit3", shift: false });
  assert.deepEqual(usKey("^"), { code: "Digit6", shift: true });
  assert.deepEqual(usKey(")"), { code: "Digit0", shift: true });
  assert.deepEqual(usKey("x"), { code: "KeyX", shift: null });
  assert.deepEqual(usKey("ф"), { code: "", shift: null });
  assert.equal(usKey("Enter"), null);
});

test("Option writes characters on a Mac", () => {
  const option = { key: "[", altKey: true, ctrlKey: false, metaKey: false };
  assert.ok(isWrittenWithOption(option, true));
  assert.ok(!isWrittenWithOption(option, false));
  assert.ok(!isWrittenWithOption({ ...option, key: "ArrowLeft" }, true));
  assert.ok(!isWrittenWithOption({ ...option, metaKey: true }, true));
});
