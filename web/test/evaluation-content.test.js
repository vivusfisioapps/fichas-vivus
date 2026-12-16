import assert from "node:assert/strict";
import test from "node:test";
import { canAddEvaluationGroup, normalizeEvaluationContent } from "../src/evaluation-content.js";

test("older evaluations retain their first test and exercise with observations", () => {
  const old = {
    profession: "Fisioterapeuta", tests: "Marcha", testObservations: "Sem dor",
    exercises: "Mobilidade", exerciseObservations: "Bem tolerado"
  };
  const content = normalizeEvaluationContent(old);
  assert.deepEqual(content.testGroups, [{ test: "Marcha", observation: "Sem dor" }]);
  assert.deepEqual(content.exerciseGroups, [{ exercise: "Mobilidade", observation: "Bem tolerado" }]);
  assert.equal(content.profession, "Fisioterapeuta");
  assert.equal("tests" in content, false);
  assert.equal(old.tests, "Marcha");
});

test("additional evaluation groups keep their own observations", () => {
  const content = normalizeEvaluationContent({
    testGroups: [{ test: "Marcha", observation: "A" }, { test: "Equilíbrio", observation: "B" }],
    exerciseGroups: [{ exercise: "Ponte", observation: "C" }, { exercise: "Agachamento", observation: "D" }]
  });
  assert.equal(content.testGroups[1].observation, "B");
  assert.equal(content.exerciseGroups[1].observation, "D");
  assert.equal(canAddEvaluationGroup(content.testGroups, "test"), true);
  assert.equal(canAddEvaluationGroup(content.exerciseGroups, "exercise"), true);
  content.testGroups[1].test = "  ";
  assert.equal(canAddEvaluationGroup(content.testGroups, "test"), false);
});
