import { cordOrientations } from './orientation.mjs'

function index(rows, key) {
  const groups = new Map()
  for (const row of rows) {
    const id = row[key]
    if (!groups.has(id)) groups.set(id, [])
    groups.get(id).push(row)
  }
  return groups
}

const list = (map, key) => map.get(key) ?? []
const clean = (value) => typeof value === 'string' ? value.trim() || null : value

function loadSource(db, namespace) {
  const query = (table, columns, order = '') => db.prepare(
    `SELECT ${columns} FROM ${namespace}_${table}${order ? ` ORDER BY ${order}` : ''}`,
  ).all()
  const descriptions = new Map(query('khipu_main', namespace === 'okr'
    ? '*, OKR_NUM AS registry_id' : '*, NULL AS registry_id').map((row) => [row.KHIPU_ID, row]))
  const cords = index(query('cord', '*', 'CORD_ORDINAL, CORD_ID'), 'KHIPU_ID')
  const primary = index(query('primary_cord', '*', 'PCORD_ID'), 'KHIPU_ID')
  const groups = index(query('cord_cluster', '*', 'ORDINAL, CLUSTER_ID'), 'KHIPU_ID')
  const colorRows = query('ascher_cord_color', '*', 'COLOR_RANGE, color_id')
  const colors = index(colorRows.filter((row) => row.PCORD_FLAG !== 1), 'CORD_ID')
  const primaryColors = index(colorRows.filter((row) => row.PCORD_FLAG === 1), 'CORD_ID')
  const knots = index(query('knot', '*', 'CLUSTER_ORDINAL, KNOT_ORDINAL, KNOT_ID'), 'CORD_ID')
  const knotGroups = index(query('knot_cluster', '*', 'START_POS, ORDINAL, CLUSTER_ID'), 'CORD_ID')
  const sleeves = namespace === 'okr' ? index(query('canuto', '*', 'CTO_ORDINAL, CANUTO_ID'), 'KHIPU_ID') : new Map()
  const sleeveGroups = namespace === 'okr' ? index(query('canuto_cluster', '*'), 'KHIPU_ID') : new Map()
  const sleeveColors = namespace === 'okr' ? index(query('ascher_canuto_color', '*', 'COLOR_RANGE'), 'CANUTO_ID') : new Map()
  const wraps = namespace === 'okr' ? index(query('canutito', '*', 'START_POS'), 'CORD_ID') : new Map()
  const wrapColors = namespace === 'okr' ? index(query('ascher_canutito_color', '*', 'COLOR_RANGE'), 'CANUTITO_ID') : new Map()

  function intervals(rows) {
    return rows.map((row) => ({
      order: row.COLOR_RANGE, startCm: row.RANGE_BEG, endCm: row.RANGE_END,
      codes: Array.from({ length: 5 }, (_, i) => clean(row[`COLOR_CD_${i + 1}`]) ?? null),
      operators: Array.from({ length: 4 }, (_, i) => clean(row[`OPERATOR_${i + 1}`]) ?? null),
      label: clean(row.FULL_COLOR), notes: clean(row.NOTES),
    }))
  }

  function read(id, curated) {
    const recordGroupRows = list(groups, id)
    const readKnots = (cordId) => {
      const members = index(list(knots, cordId), 'CLUSTER_ID')
      const rowIds = new Set()
      const normalizeKnots = (rows) => rows.map((knot) => ({
        id: knot.KNOT_ID, type: clean(knot.TYPE_CODE), direction: clean(knot.DIRECTION),
        turns: knot.NUM_TURNS, axis: clean(knot.AXIS_ORIENTATION), order: knot.KNOT_ORDINAL,
      }))
      const positioned = list(knotGroups, cordId).map((group) => {
        rowIds.add(group.CLUSTER_ID)
        return {
          id: group.CLUSTER_ID, startCm: group.START_POS, endCm: group.END_POS,
          count: group.NUM_KNOTS, value: group.TOTAL_VALUE, notes: clean(group.NOTES),
          knots: normalizeKnots(list(members, group.CLUSTER_ID)),
        }
      })
      for (const [clusterId, rows] of members) {
        if (!rowIds.has(clusterId)) {
          positioned.push({ id: clusterId, startCm: null, endCm: null, count: rows.length, knots: normalizeKnots(rows) })
        }
      }
      return positioned
    }
    const rawCords = list(cords, id)
    const cordLevels = new Map(rawCords.map((cord) => [cord.CORD_ID, cord.CORD_LEVEL]))
    const primaryRows = list(primary, id)
    const primaryIds = new Set(primaryRows.map((cord) => cord.PCORD_ID))
    const cordId = (numeric) => `${namespace}:cord:${numeric}`
    const physical = (row, length) => ({
      lengthCm: length, thicknessMm: row.THICKNESS, fiber: clean(row.FIBER),
      twist: clean(row.TWIST), termination: clean(row.TERMINATION),
    })
    return {
      source: namespace, sourceId: id,
      condition: clean(descriptions.get(id)?.CONDITIONOFKHIPU),
      notes: clean(descriptions.get(id)?.NOTES),
      groups: recordGroupRows.map((group) => ({
        id: group.CLUSTER_ID, parent: group.CORD_ID, order: group.ORDINAL,
        startCm: group.START_POSITION, endCm: group.END_POSITION, spacingCm: group.SPACING,
      })),
      primary: primaryRows.map((row) => ({
        id: row.PCORD_ID, ...physical(row, row.PCORD_LENGTH), connectedTo: row.ATTACHED_TO_ID || null,
        structure: clean(row.STRUCTURE), beginning: clean(row.BEGINNING), notes: clean(row.NOTES),
        colors: intervals(list(primaryColors, row.PCORD_ID)),
        knotGroups: readKnots(row.PCORD_ID),
      })),
      sleeves: list(sleeves, id).map((row) => ({
        id: row.CANUTO_ID, order: row.CTO_ORDINAL, level: row.CTO_LEVEL,
        groupId: row.CTO_CLUSTER_ID, primaryId: row.PENDANT_FROM,
        lengthCm: row.CANUTO_LENGTH, attachCm: row.ATTACH_POS, loops: row.NUM_LOOPS,
        colors: intervals(list(sleeveColors, row.CANUTO_ID)),
      })),
      sleeveGroups: list(sleeveGroups, id).map((row) => ({
        id: row.CTO_CLUSTER_ID, startCm: row.START_POSITION, endCm: row.END_POSITION,
      })),
      cords: rawCords.map((row) => {
        const curatedCord = curated.get(cordId(row.CORD_ID))
        const parent = [row.PENDANT_FROM, row.ATTACHED_TO].find((candidate) =>
          cordLevels.has(candidate) && Math.abs(cordLevels.get(candidate)) < Math.abs(row.CORD_LEVEL))
        const primaryId = [row.PENDANT_FROM, row.ATTACHED_TO].find((candidate) => primaryIds.has(candidate))
        return {
          cord_id: cordId(row.CORD_ID), recorded_order: row.CORD_ORDINAL, okr_level: row.CORD_LEVEL,
          parent_cord_id: curatedCord?.parent_cord_id ?? (parent ? cordId(parent) : null),
          total_value: curatedCord?.total_value ?? null, value_status: curatedCord?.value_status ?? null,
          color_pattern: curatedCord?.color_pattern ?? null,
          ...physical(row, row.CORD_LENGTH), primaryId: primaryId ?? null,
          groupId: row.CLUSTER_ID || null, sleeveId: row.CANUTO_ID || null,
          groupOrder: row.CLUSTER_ORDINAL, attachCm: row.ATTACH_POS,
          attachment: clean(row.ATTACHMENT_TYPE), twistAngle: row.TWIST_ANGLE,
          classification: clean(row.CORD_CLASSIFICATION), notes: clean(row.CORD_NOTES),
          colors: intervals(list(colors, row.CORD_ID)),
          knotGroups: readKnots(row.CORD_ID),
          wraps: list(wraps, row.CORD_ID).map((wrap) => ({
            id: wrap.CANUTITO_ID, startCm: wrap.START_POS, endCm: wrap.END_POS,
            lengthCm: wrap.CANUTITO_LENGTH, notes: clean(wrap.NOTES),
            colors: intervals(list(wrapColors, wrap.CANUTITO_ID)),
          })),
        }
      }),
    }
  }
  return { descriptions, read }
}

export function loadCollection(db) {
  const sources = Object.fromEntries(['okr', 'as1_as9'].map((name) => [name, loadSource(db, name)]))
  const curated = new Map(db.prepare('SELECT * FROM cord').all().map((row) => [row.cord_id, row]))
  const crossReferences = new Map(db.prepare('SELECT * FROM source_record').all().map((row) => [
    `${row.quipu_id}:${row.record_index}`, row,
  ]))
  const represented = new Set()
  const entries = db.prepare('SELECT * FROM quipu ORDER BY quipu_id').all().map((row) => ({
    ...row,
    records: JSON.parse(row.okr_ids).map((id, i) => {
      const ref = crossReferences.get(`${row.quipu_id}:${i + 1}`)
      if (!ref) return { id, cords: [] }
      represented.add(id)
      return { id, ...sources[ref.source].read(ref.okr_quipu_id, curated) }
    }),
  }))
  const rawIds = new Map([...sources.okr.descriptions.values()].map((row) => [row.registry_id, row.KHIPU_ID]))
  const curatedIds = new Set(entries.flatMap((row) => row.records.map(({ id }) => id)))
  const registry = db.prepare('SELECT * FROM okr_registry ORDER BY okr_id').all()
  for (const row of registry) {
    const id = row.okr_id
    const rawId = rawIds.get(id)
    if (represented.has(id) || (!rawId && curatedIds.has(id))) continue
    const info = sources.okr.descriptions.get(rawId)
    entries.push({
      quipu_id: id, alias: clean(row.other_names),
      museum: [row.collection_location, row.city_state, row.country].map(clean).filter(Boolean).join(', '),
      provenance: clean(info?.PROVENANCE), accession: clean(row.collection_number),
      records: [{ id, ...(rawId ? sources.okr.read(rawId, curated) : { cords: [] }) }],
    })
  }
  for (const entry of entries) {
    entry.count = entry.records.reduce((total, record) => total + record.cords.length, 0)
    for (const record of entry.records) {
      const directions = cordOrientations(record.cords)
      for (const cord of record.cords) {
        cord.orientation = directions.get(cord.cord_id) < 0 ? 'up' : 'down'
      }
    }
  }
  const palette = new Map(db.prepare('SELECT AS_COLOR_CD, R_DEC, G_DEC, B_DEC FROM okr_ascher_color_dc').all()
    .filter(({ R_DEC, G_DEC, B_DEC }) => [R_DEC, G_DEC, B_DEC].every((value) => Number.isFinite(value) && value >= 0 && value <= 1))
    .map(({ AS_COLOR_CD, R_DEC, G_DEC, B_DEC }) => [AS_COLOR_CD.trim(), `#${[R_DEC, G_DEC, B_DEC].map((value) => Math.round(value * 255).toString(16).padStart(2, '0')).join('')}`]))
  return { entries, palette, registryCount: registry.length }
}
