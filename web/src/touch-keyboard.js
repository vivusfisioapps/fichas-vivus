import { scrollDistanceToShowField } from "./field-visibility.js";

function keepFocusedFieldVisible() {
  if (!window.matchMedia("(pointer: coarse)").matches) return;
  const field = document.activeElement;
  if (!(field instanceof HTMLTextAreaElement || field instanceof HTMLInputElement &&
    ["text", "email", "password", "search", "tel", "url", "number"].includes(field.type)) ||
    !field.closest(".workspace-form, .access-form")) {
    document.documentElement.style.removeProperty("--keyboard-inset");
    return;
  }
  const viewport = window.visualViewport;
  const keyboardInset = Math.max(0, window.innerHeight - (viewport?.height ?? window.innerHeight) -
    (viewport?.offsetTop ?? 0));
  document.documentElement.style.setProperty("--keyboard-inset", `${Math.ceil(keyboardInset)}px`);
  const rect = field.getBoundingClientRect();
  const distance = scrollDistanceToShowField(rect, viewport?.offsetTop ?? 0,
    viewport?.height ?? window.innerHeight);
  if (Math.abs(distance) > 1) window.scrollBy({ top: distance, behavior: "auto" });
}

window.addEventListener("focusin", () => requestAnimationFrame(keepFocusedFieldVisible));
window.addEventListener("focusout", () => requestAnimationFrame(keepFocusedFieldVisible));
window.visualViewport?.addEventListener("resize", () => requestAnimationFrame(keepFocusedFieldVisible));
window.addEventListener("resize", () => requestAnimationFrame(keepFocusedFieldVisible));
