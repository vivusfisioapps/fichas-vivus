export function normalizeEvaluationContent(stored = {}) {
  const content = { ...stored };
  const testGroups = Array.isArray(content.testGroups) && content.testGroups.length
    ? content.testGroups
    : [{ test: content.tests || "", observation: content.testObservations || "" }];
  const exerciseGroups = Array.isArray(content.exerciseGroups) && content.exerciseGroups.length
    ? content.exerciseGroups
    : [{ exercise: content.exercises || "", observation: content.exerciseObservations || "" }];
  content.testGroups = testGroups.map((group) => ({
    test: typeof group?.test === "string" ? group.test : "",
    observation: typeof group?.observation === "string" ? group.observation : ""
  }));
  content.exerciseGroups = exerciseGroups.map((group) => ({
    exercise: typeof group?.exercise === "string" ? group.exercise : "",
    observation: typeof group?.observation === "string" ? group.observation : ""
  }));
  delete content.tests;
  delete content.testObservations;
  delete content.exercises;
  delete content.exerciseObservations;
  return content;
}

export function canAddEvaluationGroup(groups, key) {
  return Array.isArray(groups) && groups.length > 0 &&
    groups.every((group) => typeof group?.[key] === "string" && group[key].trim().length > 0);
}
