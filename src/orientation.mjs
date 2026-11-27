export function cordOrientations(cords) {
  const byId = new Map(cords.map((cord) => [cord.cord_id, cord]))
  const directions = new Map()

  function direction(cord) {
    if (directions.has(cord.cord_id)) return directions.get(cord.cord_id)
    const parent = byId.get(cord.parent_cord_id)
    // Positive levels describe depth; T and TPA can be recorded at level 1.
    const above = cord.okr_level < 0 || ['T', 'TPA'].includes(cord.classification)
    const inherits = parent && Math.abs(parent.okr_level) < Math.abs(cord.okr_level)
    const result = above ? -1 : inherits ? direction(parent) : 1
    directions.set(cord.cord_id, result)
    return result
  }

  for (const cord of cords) direction(cord)
  return directions
}
