export function thumbnail(records, palette) {
  const rootSets = records.map(({ cords }) => cords.filter((cord) => Math.abs(cord.okr_level) === 1))
  const total = rootSets.reduce((count, roots) => count + roots.length, 0)
  const width = 320
  const height = 142
  const svg = (body) => `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" fill="none" stroke-linecap="round">${body}</svg>`
  if (!total) return svg('<path d="M127 71h66" stroke="#8c8074" stroke-width="1.5" stroke-dasharray="2 5"/>')
  const slots = Math.min(total, 56)
  const chosen = rootSets.filter((set) => set.length).map((roots) => {
    const shown = Math.max(1, Math.round(slots * roots.length / total))
    return Array.from({ length: shown }, (_, i) => roots[Math.floor(i * roots.length / shown)])
  })
  const lengths = chosen.flat().filter((cord) => cord.lengthCm > 0)
  const upper = Math.max(0, ...lengths.filter((cord) => cord.orientation === 'up').map((cord) => cord.lengthCm))
  const lower = Math.max(1, ...lengths.filter((cord) => cord.orientation !== 'up').map((cord) => cord.lengthCm))
  const unit = 102 / (upper + lower)
  const y = 20 + upper * unit
  const gaps = (chosen.length - 1) * 12
  const segments = chosen.reduce((count, roots) => count + roots.length, 0) - chosen.length
  const step = Math.min(16, (250 - gaps) / Math.max(segments, 1))
  let x = (width - segments * step - gaps) / 2
  const paths = []
  for (const roots of chosen) {
    paths.push(`<path d="M${x - 5} ${y}h${(roots.length - 1) * step + 10}" stroke="#57483d" stroke-width="2.5"/>`)
    for (const cord of roots) {
      const length = Math.max(5, cord.lengthCm > 0 ? cord.lengthCm * unit : 34)
      const end = Math.max(6, Math.min(height - 7, y + (cord.orientation === 'up' ? -1 : 1) * length))
      const color = palette.get(cord.colors?.[0]?.codes?.[0]) ?? '#8a8176'
      const dash = cord.lengthCm > 0 ? '' : ' stroke-dasharray="2 2"'
      paths.push(`<path d="M${x.toFixed(1)} ${y}V${end.toFixed(1)}" stroke="${color}" stroke-width="${Math.min(2.4, step * 0.55)}"${dash}/>`)
      x += step
    }
    x += 12 - step
  }
  return svg(paths.join(''))
}

export function measuredPreview(diagrams) {
  const width = 320
  const height = 156
  const gap = 8
  const available = height - 2 * gap
  const totalHeight = diagrams.reduce((sum, diagram) => sum + diagram.height, 0)
  const widest = Math.max(...diagrams.map((diagram) => diagram.width))
  const scale = Math.min((width - 2 * gap) / widest, (available - gap * (diagrams.length - 1)) / totalHeight)
  let y = (height - totalHeight * scale - gap * (diagrams.length - 1)) / 2
  const views = diagrams.map(({ width: w, height: h, svg }) => {
    // Only the record's layers: omit the SVG's top-level scale bar, and retain
    // the same centerlines, knot marks, and record grouping at thumbnail size.
    const geometry = [...svg.matchAll(/<g transform="translate\(0 [\d.]+\)">.*?<\/g>/g)]
      .map(([group]) => group).join('')
      .replace(/stroke-width="([\d.]+)"/g, (_, stroke) => `stroke-width="${Math.max(Number(stroke), 0.42 / scale).toFixed(3)}"`)
    const result = `<svg x="${(width - w * scale) / 2}" y="${y}" width="${w * scale}" height="${h * scale}" viewBox="0 0 ${w} ${h}">${geometry}</svg>`
    y += h * scale + gap
    return result
  })
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">${views.join('')}</svg>`
}
