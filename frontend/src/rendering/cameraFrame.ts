export function orthographicHeight(distance: number, fovDegrees: number) {
  return 2 * Math.max(distance, 1) * Math.tan((fovDegrees * Math.PI) / 360)
}

export function perspectiveFov(distance: number, height: number) {
  const safeDistance = Math.max(distance, 1)
  return (2 * Math.atan(Math.max(height, 1) / 2 / safeDistance) * 180) / Math.PI
}
