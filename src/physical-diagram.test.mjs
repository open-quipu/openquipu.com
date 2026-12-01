import assert from 'node:assert/strict'
import test from 'node:test'
import { recordDiagram } from './physical-diagram.mjs'

test('coincident attachments fit nested bends, descendants, and adjacent roots in both viewers', () => {
  const palette = new Map()
  function cord(id, parent, level, attachCm) {
    const color_pattern = `#${id.toString(16).padStart(6, '0')}`
    palette.set(color_pattern, color_pattern)
    return {
      cord_id: id, parent_cord_id: parent, okr_level: level, primaryId: 'primary',
      attachCm, lengthCm: 12, thicknessMm: 10, color_pattern, colors: [], wraps: [],
      knotGroups: [{ startCm: 5, endCm: 5, knots: [{ type: 'EE' }, { type: 'EE' }] }],
    }
  }
  const children = Array.from({ length: 32 }, (_, i) => cord(i + 3, 1, 2, 3))
  const nested = children.flatMap((child, i) => [cord(35 + 2 * i, child.cord_id, 3, 0.5), cord(36 + 2 * i, child.cord_id, 3, 0.5)])
  for (let i = 1; i < nested.length; i += 2) nested[i].lengthCm = 15
  const cords = [cord(1, null, 1, 2), cord(2, null, 1, 2), ...children, ...nested]
  const record = { id: 'dense', cords, primary: [{ id: 'primary', lengthCm: 10 }], groups: [], sleeves: [], sleeveGroups: [] }
  const svg = recordDiagram(record, palette, { spread: true }).svg
  const model = recordDiagram(record, palette, { spread: true, textured: true }).svg
  function pathsByColor(source) {
    return new Map([...source.matchAll(/<path d="([^"]+)"[^>]* stroke="([^"]+)"/g)]
      .map(([, path, color]) => [color, path]))
  }
  const paths = pathsByColor(svg)
  const modelPaths = pathsByColor(model)
  const path = (cord) => paths.get(cord.color_pattern)
  const axes = []
  for (const item of cords) {
    const data = path(item)
    assert.ok(data, `missing cord ${item.cord_id}`)
    assert.equal(data, modelPaths.get(item.color_pattern), '2D and 3D centerlines match')
    const [, x] = data.match(/L([\d.]+) [\d.]+$/)
    axes.push(Number(x))
  }
  axes.sort((a, b) => a - b)
  assert.ok(axes.every((x, i) => i === 0 || x - axes[i - 1] >= 13))
  assert.equal(axes.at(-1), Number(path(cords[1]).match(/^M([\d.]+)/)[1]), 'neighbor starts beyond the entire branch family')
  function verifyNest(siblings) {
    let previousBend
    for (const child of siblings) {
      // Each curve joins its own stem tangentially, and each inner arm fits
      // between the parent and the preceding outer arm.
      const data = path(child)
      const match = data.match(/^M([\d.]+) ([\d.]+)Q([\d.]+) \2 \3 ([\d.]+)L\3 ([\d.]+)$/)
      assert.ok(match, data)
      const [, axis, start, stem, tangent, end] = match.map(Number)
      assert.ok(start < tangent && tangent < end)
      assert.ok(stem > axis)
      if (previousBend) {
        assert.equal(axis, previousBend.axis)
        assert.ok(previousBend.stem - stem >= 13)
        assert.ok(start - previousBend.tangent >= 13)
      }
      previousBend = { axis, stem, tangent }
    }
  }
  verifyNest(children)
  for (let i = 0; i < nested.length; i += 2) verifyNest([nested[i + 1], nested[i]])
})
