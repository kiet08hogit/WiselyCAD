import type { Vec3 } from '../state/editorStore'

const previews = new WeakMap<object, Vec3>()

export function storedPreview(mesh: object) {
  return previews.get(mesh)
}

export function rememberPreview(mesh: object, scale: Vec3) {
  previews.set(mesh, [scale[0], scale[1], scale[2]])
}

export function clearPreview(mesh: object) {
  previews.delete(mesh)
}

export function gizmoScale(current: Vec3, preview: Vec3 | undefined, keepsObjectScale: boolean): Vec3 {
  if (keepsObjectScale || !preview || preview.some((value) => Math.abs(value) < 1e-9)) return current
  return [current[0] / preview[0], current[1] / preview[1], current[2] / preview[2]]
}
