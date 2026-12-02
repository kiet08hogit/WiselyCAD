export type SolidParams =
  | { kind: 'box'; x: number; y: number; z: number }
  | { kind: 'cylinder'; diameter: number; height: number }
  | { kind: 'sphere'; diameter: number }
  | { kind: 'cone'; diameter: number; height: number }

export type SolidKind = SolidParams['kind']

const labels: Record<SolidKind, string> = {
  box: 'Box',
  cylinder: 'Cylinder',
  sphere: 'Sphere',
  cone: 'Cone',
}

export function solidLabel(kind: SolidKind) {
  return labels[kind]
}

export function bodyLabel(params: { kind: SolidKind | 'boolean' | 'reference'; op?: 'union' | 'subtract' | 'intersect' }) {
  if (params.kind === 'boolean') {
    if (params.op === 'union') return 'Union'
    if (params.op === 'intersect') return 'Intersect'
    return 'Subtract'
  }
  if (params.kind === 'reference') return 'Reference'
  return labels[params.kind]
}

export function expectedVolume(params: SolidParams) {
  switch (params.kind) {
    case 'box':
      return params.x * params.y * params.z
    case 'cylinder':
      return Math.PI * (params.diameter / 2) ** 2 * params.height
    case 'sphere':
      return (4 / 3) * Math.PI * (params.diameter / 2) ** 3
    case 'cone':
      return (1 / 3) * Math.PI * (params.diameter / 2) ** 2 * params.height
  }
}

export function validateSolid(params: SolidParams): string | null {
  const values = dimensionValues(params)
  if (values.some((value) => !Number.isFinite(value))) return 'Dimensions must be finite numbers.'
  if (values.some((value) => value <= 0)) return 'Dimensions must be greater than 0 mm.'
  return null
}

export function dimensionValues(params: SolidParams) {
  switch (params.kind) {
    case 'box':
      return [params.x, params.y, params.z]
    case 'cylinder':
    case 'cone':
      return [params.diameter, params.height]
    case 'sphere':
      return [params.diameter]
  }
}

export function defaultSolid(kind: SolidKind): SolidParams {
  switch (kind) {
    case 'box':
      return { kind: 'box', x: 20, y: 20, z: 20 }
    case 'cylinder':
      return { kind: 'cylinder', diameter: 8, height: 20 }
    case 'sphere':
      return { kind: 'sphere', diameter: 20 }
    case 'cone':
      return { kind: 'cone', diameter: 16, height: 20 }
  }
}

export function bakeScale(params: SolidParams, scale: [number, number, number]): SolidParams {
  const [sx, sy, sz] = scale.map((value) => Math.abs(value)) as [number, number, number]
  switch (params.kind) {
    case 'box':
      return { kind: 'box', x: params.x * sx, y: params.y * sy, z: params.z * sz }
    case 'cylinder':
      return { kind: 'cylinder', diameter: params.diameter * ((sx + sy) / 2), height: params.height * sz }
    case 'sphere':
      return { kind: 'sphere', diameter: params.diameter * ((sx + sy + sz) / 3) }
    case 'cone':
      return { kind: 'cone', diameter: params.diameter * ((sx + sy) / 2), height: params.height * sz }
  }
}
