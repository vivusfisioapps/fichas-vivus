import assert from "node:assert/strict";
import test from "node:test";
import { keyboardGeometry, scrollDistanceToShowField } from "../src/field-visibility.js";

test("moves a focused field above the open keyboard", () => {
  assert.equal(scrollDistanceToShowField({ top: 500, bottom: 600, height: 100 }, 0, 400), 220);
});

test("does not move a field already visible above the keyboard", () => {
  assert.equal(scrollDistanceToShowField({ top: 100, bottom: 200, height: 100 }, 0, 400), 0);
});

test("positions a tall field by its top when it cannot fit entirely", () => {
  assert.equal(scrollDistanceToShowField({ top: 300, bottom: 800, height: 500 }, 0, 400), 280);
});

test("keyboard geometry distinguishes browser chrome from a keyboard", () => {
  assert.deepEqual(keyboardGeometry(700, 700, 620), { isOpen: false, inset: 0 });
  assert.deepEqual(keyboardGeometry(700, 700, 380, 20), { isOpen: true, inset: 300 });
  assert.deepEqual(keyboardGeometry(380, 700, 380), { isOpen: true, inset: 0 });
});
