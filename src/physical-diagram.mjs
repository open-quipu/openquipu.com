const scale = 8
const neutral = '#71675d'
const primaryNeutral = '#625549'
const ink = '#27201a'
const round = (value) => Math.round(value * 100) / 100
const nonnegative = (value) => Number.isFinite(value) && value >= 0
const measured = (value) => nonnegative(value) && value > 0
const groupHasPosition = (group) => group && nonnegative(group.startCm) && measured(Math.max(group.startCm, group.endCm ?? 0))
const cordDirection = (cord) => cord.orientation === 'up' ? -1 : 1
const knotRadius = (weight) => Math.max(0.56, weight * 0.62)
const fiber = (svg, item, textured) => textured
  ? `<g data-twist="${item?.twist === 'Z' ? -1 : item?.twist === 'S' ? 1 : 0}" data-nap="${['CL', 'W', 'H', 'AH'].includes(item?.fiber) ? 1 : 0}">${svg}</g>`
  : svg

function codeColors(codes, palette) {
  return [...new Set(codes.filter(Boolean).map((code) => palette.get(code) ?? neutral))]
}

function straightPath(start, end, across, horizontal) {
  const at = (value) => (horizontal ? `${round(value)} ${round(across)}` : `${round(across)} ${round(value)}`)
  return `M${at(start)}L${at(end)}`
}

function drawColor(path, weight, swatches, dashed = false, layer = 0, textured = false) {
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

function paint({ start, length, direction = 1, across, weight, item, palette, horizontal = false, fallback = neutral, dashed = false, project = (x) => x, trace, textured }) {
  const ranges = item.colors ?? []
  const color = (row) => codeColors(row.codes, palette)
  const intervals = ranges.filter((range) => nonnegative(range.startCm) && range.endCm > range.startCm)
  const simple = !intervals.length && ranges.length === 1 ? color(ranges[0]) : []
  const base = simple.length ? simple : [intervals.length ? neutral : fallback]
  const path = trace ?? ((from, to) => straightPath(
    project(start + direction * from), project(start + direction * to), across, horizontal,
  ))
  const span = (from, to, colors, broken = false, layer = 0) => drawColor(path(from, to), weight, colors, broken, layer, textured)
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

function drawKnots(cord, x, y, length, direction, weight, horizontal = false, project = (x) => x, material, centerAt) {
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
      const center = centerAt?.(along)
      const toPoint = (cross, axial) => {
        if (center) return [center.x + cross - x, center.y + axial - along].map(round)
        return (horizontal ? [project(axial), cross] : [cross, axial]).map(round)
      }
      const circle = (cross, axial, r) => {
        const [cx, cy] = toPoint(cross, axial)
        return `<circle cx="${cx}" cy="${cy}" r="${round(r)}" fill="${color}"/>`
      }
      const r = knotRadius(weight)
      if (knot.type === 'E' || knot.type === 'EE') {
        return circle(across - r * 0.55, along - r * 0.65, r * 0.78) + circle(across + r * 0.55, along + r * 0.65, r * 0.78)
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
      return circle(across, along, knot.type === 'S' ? r : r * 0.78)
    })
  }).join('')
}

function cordWeight(cord, textured) {
  if (!measured(cord.thicknessMm)) return textured ? 1.15 : 0.45
  return textured
    ? Math.max(0.65, Math.min(4.5, cord.thicknessMm * scale / 10))
    : Math.max(0.29, Math.min(2.2, cord.thicknessMm * scale * 0.033))
}

const sleeveWeight = (members) => Math.max(2.5, Math.min(8, 1.2 + members * 0.9))

function spacingUnit(cords, sleeves, sleeveMembers) {
  let radius = 0
  for (const cord of cords) {
    // Use the thicker 3D marks so that the two viewers can share a layout.
    const weight = cordWeight(cord, true)
    // Figure-eight knots reach 1.33 radii sideways; coincident knots can fan out 1.2 units.
    // Long knots extend 3.5 units axially, plus the thickness of their turns.
    radius = Math.max(radius, 1.2 + 1.33 * knotRadius(weight), 3.5 + 0.3 * knotRadius(weight), (weight + 1) / 2)
  }
  for (const sleeve of sleeves) radius = Math.max(radius, sleeveWeight(sleeveMembers.get(sleeve.id)?.length ?? 0) / 2)
  return Math.ceil(radius * 2 + 3)
}

// Each side is packed from its innermost child outward. Each subtree owns a
// disjoint interval, including the lanes its own children use on both sides.
function packBranches(branches) {
  let left = 0, right = 0
  for (let i = branches.length - 1; i >= 0; i--) {
    const branch = branches[i]
    if (branch.side < 0) {
      branch.lane = -(left + branch.layout.right + 1)
      left = -branch.lane + branch.layout.left
    } else {
      branch.lane = right + branch.layout.left + 1
      right = branch.lane + branch.layout.right
    }
  }
  return { left, right, branches }
}

function projectThrough(anchors, position) {
  let low = 0, high = anchors.length
  while (low < high) {
    const middle = (low + high) >>> 1
    if (anchors[middle][0] <= position) low = middle + 1
    else high = middle
  }
  const [from, start] = anchors[Math.max(0, low - 1)]
  if (low === 0 || low === anchors.length) return start + position - from
  const [to, end] = anchors[low]
  return start + (end - start) * (position - from) / (to - from)
}

function cordPath(axis, stem, start, direction, bend) {
  const parameter = (distance) => bend ? Math.sqrt(Math.min(distance / bend, 1)) : 1
  const xAt = (t) => stem + (axis - stem) * (1 - t) ** 2
  const yAt = (distance) => start + direction * distance
  const at = (distance) => `${round(xAt(parameter(distance)))} ${round(yAt(distance))}`
  return {
    point: (distance) => ({ x: xAt(parameter(distance)), y: yAt(distance) }),
    trace(from, to) {
      let path = `M${at(from)}`
      if (from < bend) {
        const t = parameter(from), end = parameter(to)
        // Restrict the quadratic to this color/wrap span using its start tangent.
        const controlX = xAt(t) + (end - t) * (stem - axis) * (1 - t)
        const controlY = yAt(from + (end - t) * bend * t)
        path += `Q${round(controlX)} ${round(controlY)} ${at(Math.min(to, bend))}`
        from = bend
      }
      if (to > from) path += `L${at(to)}`
      return path
    },
  }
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
  const sleeveMembers = new Map(record.sleeves.map(({ id }) => [id, []]))
  for (const rootCords of roots.values()) {
    for (const cord of rootCords) sleeveMembers.get(cord.sleeveId)?.push(cord)
  }
  const unit = spacingUnit(nodes.values(), record.sleeves, sleeveMembers)
  const layouts = new Map()
  function layoutFor(cord) {
    if (layouts.has(cord)) return layouts.get(cord)
    const known = measured(cord.lengthCm)
    const descendants = children.get(cord.cord_id) ?? []
    let lengthCm = cord.lengthCm
    if (!known) {
      lengthCm = 5
      for (const { endCm } of cord.colors) if (nonnegative(endCm)) lengthCm = Math.max(lengthCm, endCm)
      for (const { startCm } of cord.knotGroups) if (nonnegative(startCm)) lengthCm = Math.max(lengthCm, startCm)
      for (const { attachCm } of descendants) if (nonnegative(attachCm)) lengthCm = Math.max(lengthCm, attachCm)
    }
    const length = lengthCm * scale
    const joins = descendants.map((child, i) => {
      const group = groups.get(child.groupId)
      const reported = measured(child.attachCm) ? child.attachCm : groupHasPosition(group) ? group.startCm : null
      const measuredJoin = reported != null && reported * scale <= length
      const along = measuredJoin ? reported * scale : length * (0.26 + 0.58 * (i + 1) / (descendants.length + 1))
      return { cord: child, layout: layoutFor(child), along, uncertain: !measuredJoin }
    })
    // At a shared attachment, put the longer measured arm on the outside.
    // Keep recorded order when the measured lengths are equal or both missing.
    if (spread) joins.sort((a, b) => a.along - b.along ||
      (b.layout.known ? b.layout.length : 0) - (a.layout.known ? a.layout.length : 0))
    // In the schematic, siblings share one side so each successive arm can
    // sit inside the previous one. The measured drawing keeps its original offsets.
    joins.forEach((join, i) => { join.side = spread || i % 2 === 0 ? 1 : -1 })
    const layout = { ...packBranches(joins), length, known }
    layouts.set(cord, layout)
    return layout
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
    function branch(cord, axis, start, stem, unknownJoin, layout = layoutFor(cord)) {
      if (drawn.has(cord.cord_id)) throw new Error(`Repeated cord ${cord.cord_id} in ${record.id}`)
      drawn.add(cord.cord_id)
      const direction = cordDirection(cord)
      const { length, known, branches } = layout
      if (known) lengthSamples++
      if (!known || unknownJoin) estimated = true
      const recordedWeight = cordWeight(cord, textured)
      const weight = spread && !textured ? Math.max(1.2, recordedWeight * 1.25) : recordedWeight
      const bend = axis === stem ? 0 : spread ? unit : Math.min(4, length * 0.25)
      const lead = spread ? bend : 0
      const anchors = [[0, lead]]
      let shift = lead
      let previousJoin = -unit
      const joins = branches.map((child) => {
        let distance = child.along
        if (spread) {
          // The outer bend clears the inner subtree before that subtree starts.
          distance = Math.max(child.along + shift, lead + unit, previousJoin + 2 * unit)
          previousJoin = distance
          shift = distance - child.along
          anchors.push([child.along, distance])
        }
        return { ...child, distance }
      })
      const path = cordPath(axis, stem, start, direction, bend)
      const project = (distance) => projectThrough(anchors, distance)
      const dashedBend = unknownJoin && known && bend > 0
      const trace = (from, to) => path.trace(from === 0 ? (dashedBend ? bend : 0) : project(from), project(to))
      const first = cord.colors[0]
      const color = first ? codeColors(first.codes, palette)[0] : palette.get(cord.color_pattern?.trim())
      const fallback = color ?? neutral
      const connector = dashedBend ? drawColor(path.trace(0, bend), weight, [fallback], true) : ''
      strokes.push(fiber(connector + paint({ length, trace, weight, item: cord, palette, fallback, dashed: !known, textured }), cord, textured))
      if (unknownJoin) marks.push(`<circle cx="${round(axis)}" cy="${round(start)}" r="0.62" fill="#f6f6f4" stroke="${neutral}" stroke-width="0.3"/>`)
      for (const wrap of cord.wraps) {
        const wrapEnd = Math.min(length, (wrap.endCm > wrap.startCm ? wrap.endCm : wrap.startCm + (wrap.lengthCm || 0)) * scale)
        const wrapStart = wrap.startCm * scale
        if (nonnegative(wrap.startCm) && wrapEnd > wrapStart) {
          strokes.push(fiber(paint({ length: wrapEnd - wrapStart, trace: (from, to) => trace(wrapStart + from, wrapStart + to),
            weight: weight + 1, item: wrap, palette, fallback: primaryNeutral, textured }), wrap, textured))
        }
      }
      const centerAt = (along) => path.point(project(Math.max(0, direction * (along - start))))
      marks.push(drawKnots(cord, stem, start, length, direction, weight, false, undefined, textured && { palette, fallback }, centerAt))
      reach(stem, path.point(project(length)).y)
      joins.forEach((child, i) => {
        const join = path.point(child.distance)
        const target = spread ? stem + child.lane * unit : Math.max(13, stem + child.side * (6 + Math.floor(i / 2) * 4))
        branch(child.cord, join.x, join.y, target, child.uncertain, child.layout)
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
    let nextRoot = railStart + unit
    let previousGroup
    const anchors = [[railStart, railStart]]
    for (const { cord, sleeve, x: original, uncertain, group } of placements) {
      const members = sleeve ? sleeveMembers.get(sleeve.id) : []
      const layout = cord ? layoutFor(cord) : packBranches(members.map((member, i) => ({
        cord: member, layout: layoutFor(member), side: i % 2 ? -1 : 1,
      })))
      if (spread && previousGroup != null && group !== previousGroup) nextRoot += unit
      const [lastOriginal, lastX] = anchors.at(-1)
      const x = spread ? Math.max(nextRoot + layout.left * unit, lastX + original - lastOriginal) : original
      if (spread) {
        anchors.push([original, x])
        nextRoot = x + (layout.right + 1) * unit
      }
      previousGroup = group
      if (cord) {
        branch(cord, x, 0, x, uncertain || loose, layout)
        continue
      }
      const measuredLength = (measured(sleeve.lengthCm) ? sleeve.lengthCm : 4) * scale
      const weight = sleeveWeight(members.length)
      const direction = Math.sign(sleeve.level) || 1
      if (uncertain || !measured(sleeve.lengthCm)) estimated = true
      if (measured(sleeve.lengthCm)) lengthSamples++
      const lastOnSide = new Map()
      let length = measuredLength
      let oppositeLength = 0
      for (const [i, member] of layout.branches.entries()) {
        const memberDirection = cordDirection(member.cord)
        const key = `${memberDirection}:${member.side}`
        const distance = spread ? (lastOnSide.get(key) ?? -unit) + 2 * unit : 0
        lastOnSide.set(key, distance)
        if (memberDirection === direction) length = Math.max(length, distance)
        else oppositeLength = Math.max(oppositeLength, distance)
        const stem = spread ? x + member.lane * unit : x + (i - (members.length - 1) / 2) * 2.1
        branch(member.cord, x, memberDirection * distance, stem, uncertain || (spread && memberDirection !== direction), member.layout)
      }
      if (oppositeLength) {
        strokes.push(drawColor(straightPath(0, -direction * oppositeLength, x, false), weight, [primaryNeutral], true))
      }
      strokes.push(paint({ start: 0, length, direction, across: x, weight, item: sleeve, palette,
        fallback: primaryNeutral, dashed: !measured(sleeve.lengthCm), textured }))
      reach(x + weight / 2, direction * length)
    }
    let rail = ''
    if (!loose) {
      const railEnd = railStart + Math.max(railLength, placed, unknown - 12)
      const endMeasured = railStart + railLength
      const project = (position) => spread && position > railStart ? projectThrough(anchors, position) : position
      const displayEnd = Math.max(project(railEnd), spread && placements.length ? anchors.at(-1)[1] : 0)
      if (displayEnd > project(endMeasured)) {
        rail += drawColor(straightPath(project(endMeasured), displayEnd, 0, true), 1.2, [primaryNeutral], true)
        estimated ||= railEnd > endMeasured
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
