export function scrollDistanceToShowField(rect, viewportTop, viewportHeight, margin = 20) {
  const visibleTop = viewportTop + margin;
  const visibleBottom = viewportTop + viewportHeight - margin;
  if (rect.height > visibleBottom - visibleTop) return rect.top - visibleTop;
  if (rect.bottom > visibleBottom) return rect.bottom - visibleBottom;
  if (rect.top < visibleTop) return rect.top - visibleTop;
  return 0;
}
