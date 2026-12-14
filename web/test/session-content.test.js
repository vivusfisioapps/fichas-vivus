import assert from "node:assert/strict";
import test from "node:test";
import { canAddExerciseGroup, cloneContent, normalizeSessionContent } from "../src/session-content.js";

test("new session plans start with one exercise and observation", () => {
  assert.deepEqual(normalizeSessionContent({ homework: "" }).exerciseGroups,
    [{ exercise: "", observation: "" }]);
});

test("older plans keep their exercise and observation in the first group", () => {
  const old = { homework: "TPC", techniques: "Mobilização", observations: "Sem dor" };
  const normalized = normalizeSessionContent(old);
  assert.deepEqual(normalized, {
    homework: "TPC",
    exerciseGroups: [{ exercise: "Mobilização", observation: "Sem dor" }]
  });
  assert.equal(old.techniques, "Mobilização");
});

test("multiple groups remain separate from the saved snapshot", () => {
  const groups = [{ exercise: "A", observation: "A1" }, { exercise: "B", observation: "B1" }];
  const content = normalizeSessionContent({ exerciseGroups: groups });
  const saved = cloneContent(content);
  content.exerciseGroups[1].observation = "Alterada";
  assert.equal(saved.exerciseGroups[1].observation, "B1");
  assert.equal(groups[1].observation, "B1");
});

test("another exercise requires a description in every existing group", () => {
  assert.equal(canAddExerciseGroup([{ exercise: "", observation: "Nota" }]), false);
  assert.equal(canAddExerciseGroup([{ exercise: "  ", observation: "" }]), false);
  assert.equal(canAddExerciseGroup([{ exercise: "Mobilização", observation: "" }]), true);
  assert.equal(canAddExerciseGroup([{ exercise: "A" }, { exercise: "" }]), false);
});
