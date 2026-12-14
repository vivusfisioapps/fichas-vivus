export function cloneContent(content) {
  return JSON.parse(JSON.stringify(content));
}

export function normalizeSessionContent(stored = {}) {
  const content = { ...stored };
  const groups = Array.isArray(content.exerciseGroups) && content.exerciseGroups.length
    ? content.exerciseGroups
    : [{ exercise: content.techniques || "", observation: content.observations || "" }];
  content.exerciseGroups = groups.map((group) => ({
    exercise: typeof group?.exercise === "string" ? group.exercise : "",
    observation: typeof group?.observation === "string" ? group.observation : ""
  }));
  delete content.techniques;
  delete content.observations;
  return content;
}

export function canAddExerciseGroup(groups) {
  return Array.isArray(groups) && groups.length > 0 &&
    groups.every((group) => typeof group?.exercise === "string" && group.exercise.trim().length > 0);
}
