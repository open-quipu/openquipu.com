const scale = 8
const neutral = '#71675d'
const primaryNeutral = '#625549'
const ink = '#27201a'
const round = (value) => Math.round(value * 100) / 100
const nonnegative = (value) => Number.isFinite(value) && value >= 0
const measured = (value) => nonnegative(value) && value > 0
const groupHasPosition = (group) => group && nonnegative(group.startCm) && measured(Math.max(group.startCm, group.endCm ?? 0))
const fiber = (svg, item, textured) => textured
  ? `<g data-twist="${item?.twist === 'Z' ? -1 : item?.twist === 'S' ? 1 : 0}" data-nap="${['CL', 'W', 'H', 'AH'].includes(item?.fiber) ? 1 : 0}">${svg}</g>`
  : svg

function codeColors(codes, palette) {
  return [...new Set(codes.filter(Boolean).map((code) => palette.get(code) ?? neutral))]
}

function drawColor(start, end, across, horizontal, weight, swatches, dashed = false, layer = 0, textured = false) {
  const at = (value) => (horizontal ? `${round(value)} ${round(across)}` : `${round(across)} ${round(value)}`)
  const path = `M${at(start)}L${at(end)}`
  if (textured && swatches.length > 1) {
    const dash = dashed ? ' stroke-dasharray="3 3"' : ''
    return `<path d="${path}" fill="none" stroke="${swatches[0]}" stroke-width="${round(weight)}" data-layer="${layer}" data-ply="${swatches.slice(1).join(' ')}"${dash}/>`
  }
  return swatches.map((color, i) => {
    const gap = 3 * (swatches.length - 1)
    const dash = i ? ` stroke-dasharray="3 ${gap}" stroke-dashoffset="${-3 * i}"` : dashed ? ' stroke-dasharray="3 3"' : ''
    return `<path d="${path}" fill="none" stroke="${color}" stroke-width="${round(weight)}"${layer || i ? ` data-layer="${layer + i}"` : ''}${dash}/>`
  }).join('')
}

function paint({ start, length, direction = 1, across, weight, item, palette, horizontal = false, fallback = neutral, dashed = false, project = (x) => x, textured }) {
  const ranges = item.colors ?? []
  const color = (row) => codeColors(row.codes, palette)
  const intervals = ranges.filter((range) => nonnegative(range.startCm) && range.endCm > range.startCm)
  const simple = !intervals.length && ranges.length === 1 ? color(ranges[0]) : []
  const base = simple.length ? simple : [intervals.length ? neutral : fallback]
  const span = (from, to, colors, broken = false, layer = 0) => drawColor(
    project(start + direction * from), project(start + direction * to), across, horizontal, weight, colors, broken, layer, textured,
  )
  return span(0, length, base, dashed) + intervals.map((range) => {
    const from = range.startCm * scale
    const to = Math.min(length, range.endCm * scale)
    const colors = color(range)
    return to > from && colors.length ? span(from, to, colors, dashed, 1) : ''
  }).join('')
}

function attachmentSlots(roots, groups, railLength) {
  const members = new Map()
  for (const root of roots) {
    if (!members.has(root.groupId)) members.set(root.groupId, [])
    members.get(root.groupId).push(root)
  }
  const result = new Map()
  for (const [id, cords] of members) {
    const group = groups.get(id)
    cords.forEach((cord, i) => {
      const explicit = measured(cord.attachCm) && (!railLength || cord.attachCm <= railLength) &&
        (!groupHasPosition(group) || (cord.attachCm >= group.startCm && cord.attachCm <= group.endCm))
      if (explicit) result.set(cord, { cm: cord.attachCm, estimated: false })
      else if (groupHasPosition(group) && (!railLength || group.startCm <= railLength)) {
        const end = Math.min(railLength || Infinity, Math.max(group.startCm, group.endCm ?? 0))
        const cm = cord.sleeveId ? group.startCm : group.startCm + (end - group.startCm) * i / Math.max(1, cords.length - 1)
        result.set(cord, { cm, estimated: cords.length > 1 && end !== group.startCm && !cord.sleeveId })
      }
    })
  }
  return result
}

function drawKnots(cord, x, y, length, direction, weight, horizontal = false, project = (x) => x, material) {
  const toPoint = (across, along) => (horizontal ? [project(along), across] : [across, along]).map(round)
  const circle = (across, along, r, color) => {
    const [cx, cy] = toPoint(across, along)
    return `<circle cx="${cx}" cy="${cy}" r="${round(r)}" fill="${color}"/>`
  }
  return (cord.knotGroups ?? []).flatMap((group) => {
    const position = group.startCm * scale
    if (!nonnegative(group.startCm) || position > length) return []
    const knots = group.knots.length ? group.knots : [{ type: null }]
    const end = nonnegative(group.endCm) && group.endCm > group.startCm ? Math.min(length, group.endCm * scale) : position
    return knots.map((knot, i) => {
      const along = y + direction * (position + (end - position) * i / Math.max(1, knots.length - 1))
      const cm = Math.abs(along - y) / scale
      const range = material && cord.colors.findLast(({ startCm, endCm }) => nonnegative(startCm) && cm >= startCm && cm <= endCm)
      const swatch = material && (range ?? (cord.colors.length === 1 ? cord.colors[0] : null))
      const color = material ? (swatch && codeColors(swatch.codes, material.palette)[0]) || material.fallback : ink
      const spread = Math.min(0.85, 2.4 / Math.max(1, knots.length - 1))
      const across = x + (end === position ? (i - (knots.length - 1) / 2) * spread : 0)
      const r = Math.max(0.56, weight * 0.62)
      if (knot.type === 'E' || knot.type === 'EE') {
        return circle(across - r * 0.55, along - r * 0.65, r * 0.78, color) + circle(across + r * 0.55, along + r * 0.65, r * 0.78, color)
      }
      if (['L', 'LL', 'BL', 'SP'].includes(knot.type)) {
        const turns = Math.max(1, Math.min(23, Math.round(knot.turns || 1)))
        const spacing = Math.min(1.25, 7 / turns)
        const lines = Array.from({ length: turns }, (_, j) => {
          const [ax, ay] = toPoint(across - r, along + (j - (turns - 1) / 2) * spacing)
          const [bx, by] = toPoint(across + r, along + (j - (turns - 1) / 2) * spacing)
          return `M${ax} ${ay}L${bx} ${by}`
        })
        return `<path d="${lines.join('')}" fill="none" stroke="${color}" stroke-width="${round(r * 0.6)}"${material ? ' data-turns=""' : ''}/>`
      }
      return circle(across, along, knot.type === 'S' ? r : r * 0.78, color)
    })
  }).join('')
}

export function recordDiagram(record, palette, { spread = false, textured = false } = {}) {
  const nodes = new Map(record.cords.map((cord) => [cord.cord_id, cord]))
  const drawn = new Set()
  const children = new Map()
  const groups = new Map(record.groups.map((group) => [group.id, group]))
  const sleeveGroups = new Map(record.sleeveGroups.map((group) => [group.id, group]))
  const sleeveIds = new Set(record.sleeves.map((sleeve) => sleeve.id))
  const roots = new Map(record.primary.map((cord) => [cord.id, []]))
  const detached = []
  for (const cord of nodes.values()) {
    if (nodes.has(cord.parent_cord_id)) {
      if (!children.has(cord.parent_cord_id)) children.set(cord.parent_cord_id, [])
      children.get(cord.parent_cord_id).push(cord)
    } else if (Math.abs(cord.okr_level) === 1) {
      const id = roots.has(cord.primaryId) ? cord.primaryId : null
      if (!roots.has(id)) roots.set(id, [])
      roots.get(id).push(cord)
    } else detached.push(cord)
  }
  const gap = 13
  const lanes = new Map()
  function laneCount(cord) {
    if (!lanes.has(cord)) {
      lanes.set(cord, 1 + (children.get(cord.cord_id) ?? []).reduce((sum, child) => sum + laneCount(child), 0))
    }
    return lanes.get(cord)
  }

  let width = 110
  let offset = 16
  let estimated = false
  let lengthSamples = 0
  const layers = []
  const chart = (main, rootCords, sleeves, loose = false) => {
    const strokes = [], marks = []
    let top = 0, bottom = 0, right = 0
    const reach = (x, y) => {
      right = Math.max(right, x + 18)
      top = Math.min(top, y - 10)
      bottom = Math.max(bottom, y + 10)
    }
    const railCm = measured(main?.lengthCm) ? main.lengthCm : 0
    const railLength = railCm * scale
    if (railCm) lengthSamples++
    function branch(cord, axis, start, stem, unknownJoin) {
      if (drawn.has(cord.cord_id)) throw new Error(`Repeated cord ${cord.cord_id} in ${record.id}`)
      drawn.add(cord.cord_id)
      const direction = cord.orientation === 'up' ? -1 : 1
      const known = measured(cord.lengthCm)
      if (known) lengthSamples++
      const descendants = children.get(cord.cord_id) ?? []
      const lowerBound = Math.max(0,
        ...cord.colors.map(({ endCm }) => nonnegative(endCm) ? endCm : 0),
        ...cord.knotGroups.map(({ startCm }) => nonnegative(startCm) ? startCm : 0),
        ...descendants.map(({ attachCm }) => nonnegative(attachCm) ? attachCm : 0),
      )
      const length = (known ? cord.lengthCm : Math.max(5, lowerBound)) * scale
      if (!known || unknownJoin) estimated = true
      const weight = textured
        ? (measured(cord.thicknessMm) ? Math.max(0.65, Math.min(4.5, cord.thicknessMm * scale / 10)) : 1.15)
        : measured(cord.thicknessMm) ? Math.max(0.29, Math.min(2.2, cord.thicknessMm * scale * 0.033)) : 0.45
      const end = start + direction * length
      const bend = Math.min(4, length * 0.25) * direction
      const first = cord.colors[0]
      const color = first ? codeColors(first.codes, palette)[0] : palette.get(cord.color_pattern?.trim())
      const fallback = color ?? neutral
      if (axis !== stem) {
        const control = `${round(stem)} ${round(start)}`
        strokes.push(fiber(`<path d="M${round(axis)} ${round(start)}Q${control} ${round(stem)} ${round(start + bend)}" fill="none" stroke="${fallback}" stroke-width="${round(weight)}"${unknownJoin ? ' stroke-dasharray="2 2"' : ''}/>`, cord, textured))
      }
      strokes.push(fiber(paint({ start, length, direction, across: stem, weight, item: cord, palette, fallback, dashed: !known, textured }), cord, textured))
      if (unknownJoin) marks.push(`<circle cx="${round(axis)}" cy="${round(start)}" r="0.62" fill="#f6f6f4" stroke="${neutral}" stroke-width="0.3"/>`)
      for (const wrap of cord.wraps) {
        const wrapEnd = Math.min(length, (wrap.endCm > wrap.startCm ? wrap.endCm : wrap.startCm + (wrap.lengthCm || 0)) * scale)
        const wrapStart = wrap.startCm * scale
        if (nonnegative(wrap.startCm) && wrapEnd > wrapStart) {
          strokes.push(paint({ start: start + direction * wrapStart, length: wrapEnd - wrapStart, direction,
            across: stem, weight: weight + 1, item: wrap, palette, fallback: primaryNeutral, textured }))
        }
      }
      marks.push(drawKnots(cord, stem, start, length, direction, weight, false, undefined, textured && { palette, fallback }))
      reach(stem, end)
      let nextLane = stem + gap
      descendants.forEach((child, i) => {
        const group = groups.get(child.groupId)
        const reported = measured(child.attachCm) ? child.attachCm : groupHasPosition(group) ? group.startCm : null
        const measuredJoin = reported != null && reported * scale <= length
        const along = measuredJoin ? reported * scale : length * (0.26 + 0.58 * (i + 1) / (descendants.length + 1))
        const side = i % 2 ? -1 : 1
        const target = spread ? nextLane : Math.max(13, stem + side * (6 + Math.floor(i / 2) * 4))
        if (spread) nextLane += gap * laneCount(child)
        branch(child, stem, start + direction * along, target, !measuredJoin)
      })
    }

    const railStart = 26
    const slots = attachmentSlots(rootCords.filter((cord) => !sleeveIds.has(cord.sleeveId)), groups, railCm)
    const sleeveSlots = attachmentSlots(sleeves, sleeveGroups, railCm)
    const placed = [...slots.values(), ...sleeveSlots.values()].reduce((max, slot) => Math.max(max, slot.cm * scale), 0)
    let unknown = Math.max(railLength, placed) + 12
    let lastGroup
    function rootPlacement(cord, knownSlots) {
      const slot = knownSlots.get(cord)
      if (slot) return { x: railStart + slot.cm * scale, uncertain: slot.estimated }
      if (lastGroup != null && lastGroup !== cord.groupId) unknown += 5
      lastGroup = cord.groupId
      unknown += 8
      return { x: railStart + unknown, uncertain: true }
    }
    const placements = rootCords.filter((cord) => !sleeveIds.has(cord.sleeveId))
      .map((cord) => ({ cord, ...rootPlacement(cord, slots), group: cord.groupId }))
    placements.push(...sleeves.map((sleeve) => ({ sleeve, ...rootPlacement(sleeve, sleeveSlots), group: sleeve.groupId })))
    if (spread) placements.sort((a, b) => a.x - b.x)
    let nextRoot = railStart + gap
    let previousGroup
    const anchors = [[railStart, railStart]]
    for (const { cord, sleeve, x: original, uncertain, group } of placements) {
      if (spread && previousGroup != null && group !== previousGroup) nextRoot += gap
      const x = spread ? nextRoot : original
      if (spread && original > anchors.at(-1)[0]) anchors.push([original, x])
      previousGroup = group
      if (cord) {
        branch(cord, x, 0, x, uncertain || loose)
        if (spread) nextRoot += gap * laneCount(cord)
        continue
      }
      const members = rootCords.filter((cord) => cord.sleeveId === sleeve.id)
      const length = (measured(sleeve.lengthCm) ? sleeve.lengthCm : 4) * scale
      const weight = Math.max(2.5, Math.min(8, 1.2 + members.length * 0.9))
      const direction = Math.sign(sleeve.level) || 1
      if (uncertain || !measured(sleeve.lengthCm)) estimated = true
      if (measured(sleeve.lengthCm)) lengthSamples++
      let memberLane = x
      for (const [i, cord] of members.entries()) {
        // A sleeve encloses the roots; their measured length includes the wrapped portion.
        const stem = spread ? memberLane : x + (i - (members.length - 1) / 2) * 2.1
        branch(cord, x, 0, stem, uncertain)
        if (spread) memberLane += laneCount(cord) * gap
      }
      strokes.push(paint({ start: 0, length, direction, across: x, weight, item: sleeve, palette,
        fallback: primaryNeutral, dashed: !measured(sleeve.lengthCm), textured }))
      reach(x + weight / 2, direction * length)
      if (spread) nextRoot = Math.max(x + gap * 2, memberLane + gap)
    }
    let rail = ''
    if (!loose) {
      const railEnd = railStart + Math.max(railLength, placed, unknown - 12)
      const endMeasured = railStart + railLength
      const finalAnchor = nextRoot
      if (spread) anchors.push([Math.max(railEnd, anchors.at(-1)[0] + 1), finalAnchor])
      const project = (position) => {
        if (!spread) return position
        const index = anchors.findIndex(([from]) => from >= position)
        if (index <= 0) return anchors[0][1]
        const [a, x] = anchors[index - 1]
        const [b, y] = anchors[index]
        return x + (y - x) * (position - a) / (b - a)
      }
      const displayEnd = spread ? nextRoot : railEnd
      if (railEnd > endMeasured) {
        rail += drawColor(project(endMeasured), displayEnd, 0, true, 1.2, [primaryNeutral], true)
        estimated = true
      }
      if (railLength) {
        const minWeight = textured ? 2.5 : 1.2
        const weight = measured(main?.thicknessMm)
          ? Math.max(minWeight, Math.min(textured ? 6 : 4.5, main.thicknessMm * scale / (textured ? 10 : 20)))
          : textured ? 2.8 : 1.8
        rail += fiber(paint({ start: railStart, length: railLength, across: 0, weight, item: main,
          palette, horizontal: true, fallback: primaryNeutral, project, textured }), main, textured)
        marks.push(drawKnots(main, 0, railStart, railLength, 1, weight, true, project, textured && { palette, fallback: primaryNeutral }))
      }
      if (main?.connectedTo) rail += `<circle cx="${railStart}" cy="0" r="3" stroke="${ink}" fill="none"/>`
      reach(displayEnd, 0)
    }
    layers.push(`<g transform="translate(0 ${round(offset - top)})">${strokes.join('')}${rail}${marks.join('')}</g>`)
    width = Math.max(width, right)
    offset += bottom - top + 28
  }
  const selectedSleeves = new Set()
  for (const [id, rootCords] of roots) {
    const primary = record.primary.find((cord) => cord.id === id)
    const sleeves = record.sleeves.filter((sleeve) => sleeve.primaryId === id || rootCords.some((cord) => cord.sleeveId === sleeve.id))
      .filter((sleeve) => !selectedSleeves.has(sleeve.id))
    sleeves.forEach((sleeve) => selectedSleeves.add(sleeve.id))
    chart(primary, rootCords, sleeves)
  }
  const unassignedSleeves = record.sleeves.filter((sleeve) => !selectedSleeves.has(sleeve.id))
  if (unassignedSleeves.length) chart(null, [], unassignedSleeves)
  if (detached.length) chart(null, detached, [], true)
  if (drawn.size !== nodes.size) throw new Error(`Diagram for ${record.id} omitted ${nodes.size - drawn.size} cords`)
  if (lengthSamples && !spread) {
    layers.push(`<path d="M26 ${offset}h80m0 -3v6m-80 -6v6" stroke="${ink}" fill="none"/><text x="26" y="${offset + 14}" font-family="sans-serif" font-size="10" fill="${ink}">10 cm</text>`)
  }
  const height = Math.ceil(offset + (lengthSamples ? 25 : 0))
  width = Math.ceil(width + 12)
  return {
    width, height, estimated, hasDetached: detached.length > 0,
    svg: `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">${layers.join('')}</svg>`,
  }
}
