// Ascher/Brezine swatches. White is darkened for legibility; unmapped codes stay neutral.
// https://www.khipufieldguide.com/sketchbook/brezine_colors.html
const colors = {
  W: '#a69c89', PK: '#ee9086', RM: '#ab343a', VR: '#4f0014', SR: '#bf2233',
  '0R': '#c34d0a', R: '#9b2f1f', R0: '#b85d43', SB: '#b15124', YY: '#ffdb8b',
  '0Y': '#c37629', SY: '#e59e1f', PG: '#8d917a', GG: '#575e4e', '0D': '#27261a',
  DG: '#232c16', GR: '#49423d', VG: '#16251c', YG: '#313830', BL: '#919192',
  BG: '#4a545c', LC: '#2c3337', GL: '#30626b', TG: '#013a33', PB: '#002f55',
  VB: '#022027', AB: '#a86540', '0B': '#64400f', BB: '#3f2512', BY: '#b48764',
  B: '#7d512d', BD: '#3d2b1f', GB: '#966a57', BS: '#753313', CB: '#32221a',
  RL: '#aa6651', EB: '#785840', DB: '#4d220e', YB: '#bb8b54', FR: '#7f180d',
  HB: '#5a3d30', LB: '#593315', KB: '#38170c', MB: '#673923', PR: '#490005',
  NB: '#95500c', RD: '#5e3830', RB: '#712f26', '0G': '#8b734b', G: '#48442d',
  '0L': '#2b2517', G0: '#52442c', D0: '#362c12', LG: '#baaf96', LA: '#7d746d',
  GA: '#503d33', MG: '#817066', GY: '#4d4234', RG: '#7a7666', KG: '#45433b',
  LD: '#464544', '0K': '#121910', FB: '#140f0b', LK: '#131313',
}
const neutral = '#8c8074'

function swatches(pattern) {
  const tokens = pattern?.match(/[A-Z0-9]+/g) ?? []
  return [...new Set(tokens.map((token) => colors[token] ?? neutral))].slice(0, 2)
}

export function recordDiagram(cords) {
  const nodes = new Map(cords.map((cord) => [cord.cord_id, { cord, children: [] }]))
  const roots = []
  const detached = []
  for (const node of nodes.values()) {
    const parent = nodes.get(node.cord.parent_cord_id)
    if (parent) parent.children.push(node)
    else if (Math.abs(node.cord.okr_level) === 1) roots.push(node)
    else detached.push(node)
  }

  const strokes = []
  const origins = []
  let x = 24
  let top = 0
  let bottom = 0

  function draw(node, startX, startY, depth, isDetached = false) {
    const endX = x
    const direction = Math.sign(node.cord.okr_level)
    const length = Math.max(23, 146 * 0.61 ** depth)
    const endY = startY + direction * length
    const turnY = startY + direction * Math.min(13, length / 4)
    const path = `M${startX} ${startY}Q${endX} ${startY} ${endX} ${turnY}V${endY}`
    const palette = swatches(node.cord.color_pattern)
    strokes.push(`<path d="${path}" stroke="${palette[0] ?? neutral}"${isDetached ? ' stroke-dasharray="4 3"' : ''}/>`)
    if (palette.length > 1 && !isDetached) {
      strokes.push(`<path d="${path}" stroke="${palette[1]}" stroke-dasharray="3 4"/>`)
    }
    top = Math.min(top, endY)
    bottom = Math.max(bottom, endY)
    x += 9
    node.children.forEach((child, i) => {
      const y = startY + direction * (15 + (length - 19) * (i + 1) / (node.children.length + 1))
      draw(child, endX, Math.round(y), depth + 1)
    })
  }

  let group
  for (const root of roots) {
    const nextGroup = root.cord.okr_group_id
    if (group != null && nextGroup != null && nextGroup !== group) x += 8
    group = nextGroup
    origins.push(x)
    draw(root, x, 0, 0)
    x += 5
  }
  const rail = origins.length ? `<path d="M14 0H${origins.at(-1) + 10}" stroke="#57483d" stroke-width="4"/>` : ''
  if (detached.length) x += 18
  for (const root of detached) {
    draw(root, x, root.cord.okr_level > 0 ? 18 : -18, 1, true)
    x += 5
  }

  const width = x + 18
  const height = Math.ceil(bottom - top) + 40
  return {
    width, height, hasDetached: detached.length > 0,
    svg: `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 ${Math.floor(top) - 20} ${width} ${height}"><g fill="none" stroke-width="2.2" stroke-linecap="round">${strokes.join('')}${rail}</g></svg>`,
  }
}

export function thumbnail(records) {
  const rootSets = records.map((cords) => cords.filter((cord) => Math.abs(cord.okr_level) === 1))
  const total = rootSets.reduce((count, roots) => count + roots.length, 0)
  const width = 320
  const height = 142
  const svg = (body) => `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" fill="none" stroke-linecap="round">${body}</svg>`
  if (!total) return svg('<path d="M127 71h66" stroke="#8c8074" stroke-width="1.5" stroke-dasharray="2 5"/>')
  const slots = Math.min(total, 56)
  const step = Math.min(16, 250 / Math.max(slots - 1, 1))
  const start = (width - step * (slots - 1)) / 2
  let x = start
  const paths = []
  for (const roots of rootSets.filter((set) => set.length)) {
    const shown = Math.max(1, Math.round(slots * roots.length / total))
    const selected = Array.from({ length: shown }, (_, i) => roots[Math.floor(i * roots.length / shown)])
    const hasUpper = selected.some((cord) => cord.okr_level < 0)
    const y = hasUpper ? 54 : 35
    paths.push(`<path d="M${x - 7} ${y}h${(shown - 1) * step + 14}" stroke="#57483d" stroke-width="3"/>`)
    for (const cord of selected) {
      const [color = neutral, second] = swatches(cord.color_pattern)
      const end = cord.okr_level < 0 ? 26 : 110
      const path = `M${x.toFixed(1)} ${y + Math.sign(cord.okr_level) * 4}V${end}`
      const weight = Math.min(3, step * 0.55)
      paths.push(`<path d="${path}" stroke="${color}" stroke-width="${weight}"/>`)
      if (second) paths.push(`<path d="${path}" stroke="${second}" stroke-width="${weight}" stroke-dasharray="2 3"/>`)
      x += step
    }
    x += 11
  }
  return svg(paths.join(''))
}
