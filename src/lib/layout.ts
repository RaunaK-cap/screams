const FOV = 45
const DISTANCE = 8

/** Seconds until every piece has landed. Matches the flight in the shaders. */
export const GATHER_SECONDS = 3

export const camera = { fov: FOV, distance: DISTANCE }

/** Half of the visible height at the jar, in world units. */
export const halfHeight = DISTANCE * Math.tan((FOV * Math.PI) / 360)

/** The jar is about 2 units wide and 3 tall before scaling. */
export function soloSpot(width: number, height: number) {
  const halfWidth = halfHeight * (width / height)
  return { x: 0, y: -0.12, scale: Math.min(1.2, halfWidth * 0.7) }
}

/** Two jars side by side: yours on the left, the stranger's on the right. */
export function duelSpots(width: number, height: number) {
  const halfWidth = halfHeight * (width / height)
  const x = Math.min(2.5, halfWidth * 0.5)
  const scale = Math.min(1, x * 0.84)
  return [
    { x: -x, y: -0.1, scale },
    { x, y: -0.1, scale },
  ] as const
}
