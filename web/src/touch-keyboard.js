import { keyboardGeometry, scrollDistanceToShowField } from "./field-visibility.js";

let baselineHeight = window.visualViewport?.height ?? window.innerHeight;
let frame = 0;
let settleTimer = 0;

function editableField() {
  const field = document.activeElement;
  if (!(field instanceof HTMLTextAreaElement || field instanceof HTMLInputElement &&
    ["text", "email", "password", "search", "tel", "url", "number"].includes(field.type))) return null;
  return field.closest(".workspace-form, .access-form") ? field : null;
}

function keepFocusedFieldVisible() {
  if (!window.matchMedia("(pointer: coarse), (max-width: 767px)").matches) return;
  const field = editableField();
  const viewport = window.visualViewport;
  if (!field) {
    baselineHeight = viewport?.height ?? window.innerHeight;
    document.documentElement.style.removeProperty("--keyboard-inset");
    document.documentElement.style.removeProperty("--keyboard-viewport-height");
    delete document.documentElement.dataset.keyboardOpen;
    return;
  }

  const { isOpen, inset } = keyboardGeometry(
    window.innerHeight, baselineHeight, viewport?.height ?? window.innerHeight, viewport?.offsetTop ?? 0
  );
  document.documentElement.style.setProperty("--keyboard-inset", `${inset}px`);
  document.documentElement.style.setProperty("--keyboard-viewport-height", `${Math.floor(viewport?.height ?? window.innerHeight)}px`);
  document.documentElement.dataset.keyboardOpen = String(isOpen);
  if (!isOpen) return;

  const rect = field.getBoundingClientRect();
  const distance = scrollDistanceToShowField(rect, viewport?.offsetTop ?? 0,
    viewport?.height ?? window.innerHeight, 28);
  if (Math.abs(distance) > 1) window.scrollBy({ top: distance, behavior: "auto" });
}

function scheduleVisibility() {
  if (frame) cancelAnimationFrame(frame);
  frame = requestAnimationFrame(() => {
    frame = 0;
    keepFocusedFieldVisible();
  });
  clearTimeout(settleTimer);
  settleTimer = setTimeout(keepFocusedFieldVisible, 140);
}

window.addEventListener("focusin", scheduleVisibility);
window.addEventListener("focusout", scheduleVisibility);
window.visualViewport?.addEventListener("resize", scheduleVisibility);
window.addEventListener("resize", scheduleVisibility);
