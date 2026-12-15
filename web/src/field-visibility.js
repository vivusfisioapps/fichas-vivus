export function scrollDistanceToShowField(rect, viewportTop, viewportHeight, margin = 20) {
  const visibleTop = viewportTop + margin;
  const visibleBottom = viewportTop + viewportHeight - margin;
  if (rect.height > visibleBottom - visibleTop) return rect.top - visibleTop;
  if (rect.bottom > visibleBottom) return rect.bottom - visibleBottom;
  if (rect.top < visibleTop) return rect.top - visibleTop;
  return 0;
}

export function keyboardGeometry(layoutHeight, baselineHeight, viewportHeight, viewportTop = 0) {
  const heightLost = Math.max(0, baselineHeight - viewportHeight);
  const coveredBottom = Math.max(0, layoutHeight - viewportHeight - viewportTop);
  const isOpen = Math.max(heightLost, coveredBottom) >= 120;
  return { isOpen, inset: isOpen ? Math.ceil(coveredBottom) : 0 };
}
