/** Pure worklet-safe camera math. Camera offsets are screen points, not map coordinates. */
export function cameraLimits(zoom: number, width: number, height: number) {
  'worklet';
  const bottom = height * 0.7 - width * 0.52 * zoom;
  const top = height * 0.3;
  const centered = (height - width * 0.52 * zoom) / 2;
  return {
    minX: width * 0.7 - width * zoom,
    maxX: width * 0.3,
    minY: bottom > top ? centered : bottom,
    maxY: bottom > top ? centered : top,
  };
}

export function clampCamera(x: number, y: number, zoom: number, width: number, height: number) {
  'worklet';
  const bounds = cameraLimits(zoom, width, height);
  // On a tall/narrow viewport the world can be shorter than the available space.
  return {
    x: Math.max(bounds.minX, Math.min(bounds.maxX, x)),
    y: Math.max(bounds.minY, Math.min(bounds.maxY, y)),
  };
}

export function zoomCamera(x: number, y: number, zoom: number, factor: number,
  focalX: number, focalY: number, width: number, height: number) {
  'worklet';
  const nextZoom = Math.max(1, Math.min(1000 / 60, zoom * factor));
  const ratio = nextZoom / zoom;
  return {
    ...clampCamera(focalX - (focalX - x) * ratio, focalY - (focalY - y) * ratio, nextZoom, width, height),
    zoom: nextZoom,
  };
}
