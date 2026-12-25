const FOV = 45
const DISTANCE = 8

/** Seconds until every piece has landed. Matches the flight in the shaders. */
export const GATHER_SECONDS = 3

export const camera = { fov: FOV, distance: DISTANCE }

/** Half of the visible height at the jar, in world units. */
export const halfHeight = DISTANCE * Math.tan((FOV * Math.PI) / 360)

/** The jar is about 2 units wide and 3 tall before scaling. */
export function jarScale(width: number, height: number): number {
  const halfWidth = halfHeight * (width / height)
  return Math.min(1.2, halfWidth * 0.7)
}
