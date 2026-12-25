import {
  BufferAttribute,
  BufferGeometry,
  CatmullRomCurve3,
  CylinderGeometry,
  LatheGeometry,
  Vector2,
  Vector3,
} from 'three'

/** Half the page, plus a margin so pieces wrap around out of sight. */
export const SPREAD = 1.35

const PIECES = 130
const GLITTER = 9_000
/** Where the first crack appears: the front, up and to the right. */
const IMPACT = new Vector3(0.45, 0.45, 0.88)

const curve = (points: [number, number][], detail: number) =>
  new CatmullRomCurve3(
    points.map(([x, y]) => new Vector3(x, y, 0)),
    false,
    'centripetal',
  )
    .getSpacedPoints(detail)
    .map(({ x, y }) => new Vector2(Math.max(0, x), y))

const JAR_OUTLINE = curve(
  [
    [0, -1.42],
    [0.5, -1.42],
    [0.86, -1.41],
    [0.98, -1.33],
    [1.02, -1.15],
    [1.02, -0.3],
    [1.02, 0.6],
    [0.98, 0.84],
    [0.84, 1.02],
    [0.76, 1.12],
    [0.75, 1.3],
    [0.75, 1.42],
  ],
  84,
)

const LID_OUTLINE = curve(
  [
    [0.8, -0.19],
    [0.86, -0.17],
    [0.86, 0],
    [0.86, 0.12],
    [0.82, 0.18],
    [0.72, 0.19],
    [0.68, 0.16],
    [0.3, 0.16],
    [0, 0.16],
  ],
  60,
)

export const LID_HEIGHT = 1.42

export const createLid = () => new LatheGeometry(LID_OUTLINE, 96)

export function createMist() {
  const geometry = new LatheGeometry(JAR_OUTLINE, 48)
  geometry.scale(0.92, 0.95, 0.92)
  return geometry
}

/** The jar and its label, broken along the same lines so they shatter together. */
export function createPieces() {
  const jar = new LatheGeometry(JAR_OUTLINE, 132)
  const label = new CylinderGeometry(1.035, 1.035, 1.02, 60, 24, true, -0.92, 1.84)
  label.translate(0, -0.3, 0)

  const surface = jar.getAttribute('position')
  const centers = Array.from({ length: PIECES }, () =>
    new Vector3().fromBufferAttribute(surface, Math.floor(Math.random() * surface.count)),
  )
  const seeds = centers.map(() => Math.random())
  const targets = centers.map((center) => pageTarget(center, -7, 2.5))
  const breakUp = (geometry: BufferGeometry) => breakApart(geometry, centers, seeds, targets)
  return { jar: breakUp(jar), label: breakUp(label) }
}

/** A spot on the page in the direction the piece already faces. */
function pageTarget(from: Vector3, back: number, front: number): Vector3 {
  const x = (Math.random() * 2 - 1) * SPREAD
  const y = (Math.random() * 2 - 1) * SPREAD
  return new Vector3(
    Math.abs(x) * Math.sign(from.x || 1),
    Math.abs(y) * Math.sign(from.y + 0.1),
    back + Math.random() * (front - back),
  )
}

/**
 * Cuts a surface into pieces. A triangle on a break is copied into every piece
 * it touches, and `aEdge` (distance to the break, negative past it) lets the
 * shader trim each copy, so breaks are clean lines instead of saw teeth. Until
 * the jar breaks only the `aMain` copy is drawn, whole, which leaves no gaps.
 */
function breakApart(
  source: BufferGeometry,
  centers: Vector3[],
  seeds: number[],
  targets: Vector3[],
): BufferGeometry {
  const position = source.getAttribute('position')
  const index = source.getIndex()!
  const point = new Vector3()

  // Distance from every vertex to every centre, plus the two nearest centres.
  const distances: Float32Array[] = []
  const nearest: number[] = []
  const second: number[] = []
  const orders: number[] = []
  for (let i = 0; i < position.count; i++) {
    point.fromBufferAttribute(position, i)
    const row = new Float32Array(centers.length)
    let a = -1
    let b = -1
    centers.forEach((center, k) => {
      row[k] = center.distanceTo(point)
      if (a < 0 || row[k] < row[a]) {
        b = a
        a = k
      } else if (b < 0 || row[k] < row[b]) b = k
    })
    distances.push(row)
    nearest.push(a)
    second.push(b)
    orders.push(Math.min(1, point.distanceTo(IMPACT) / 2.9))
  }

  const vertices: number[] = []
  const owners: number[] = []
  const edges: number[] = []
  const mains: number[] = []
  for (let i = 0; i < index.count; i += 3) {
    const corners = [index.getX(i), index.getX(i + 1), index.getX(i + 2)]
    const main = nearest[corners[0]]
    for (const piece of new Set(corners.map((corner) => nearest[corner]))) {
      for (const corner of corners) {
        const rival = nearest[corner] === piece ? second[corner] : nearest[corner]
        vertices.push(corner)
        owners.push(piece)
        mains.push(piece === main ? 1 : 0)
        edges.push((distances[corner][rival] - distances[corner][piece]) / 2)
      }
    }
  }

  const copy = (name: string, size: number) => {
    const from = source.getAttribute(name)
    const values = new Float32Array(vertices.length * size)
    vertices.forEach((vertex, i) => {
      for (let k = 0; k < size; k++) values[i * size + k] = from.getComponent(vertex, k)
    })
    return new BufferAttribute(values, size)
  }
  const perPiece = (vectors: Vector3[]) => {
    const values = new Float32Array(owners.length * 3)
    owners.forEach((owner, i) => vectors[owner].toArray(values, i * 3))
    return new BufferAttribute(values, 3)
  }
  const single = (values: number[]) => new BufferAttribute(new Float32Array(values), 1)

  const geometry = new BufferGeometry()
  geometry.setAttribute('position', copy('position', 3))
  geometry.setAttribute('normal', copy('normal', 3))
  geometry.setAttribute('uv', copy('uv', 2))
  geometry.setAttribute('aCenter', perPiece(centers))
  geometry.setAttribute('aTarget', perPiece(targets))
  geometry.setAttribute('aSeed', single(owners.map((owner) => seeds[owner])))
  geometry.setAttribute('aEdge', single(edges))
  geometry.setAttribute('aMain', single(mains))
  geometry.setAttribute('aOrder', single(vertices.map((vertex) => orders[vertex])))
  source.dispose()
  return geometry
}

/** Fine splinters that start all over the jar and fill the page. */
export function createGlitter(): BufferGeometry {
  const positions = new Float32Array(GLITTER * 3)
  const targets = new Float32Array(GLITTER * 3)
  const seeds = new Float32Array(GLITTER)
  const point = new Vector3()
  for (let i = 0; i < GLITTER; i++) {
    const outline = JAR_OUTLINE[Math.floor(Math.random() * JAR_OUTLINE.length)]
    const angle = Math.random() * Math.PI * 2
    point.set(Math.sin(angle) * outline.x, outline.y, Math.cos(angle) * outline.x)
    point.toArray(positions, i * 3)
    pageTarget(point, -12, 5).toArray(targets, i * 3)
    seeds[i] = Math.random()
  }
  const geometry = new BufferGeometry()
  geometry.setAttribute('position', new BufferAttribute(positions, 3))
  geometry.setAttribute('aTarget', new BufferAttribute(targets, 3))
  geometry.setAttribute('aSeed', new BufferAttribute(seeds, 1))
  return geometry
}
