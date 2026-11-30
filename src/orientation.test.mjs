import assert from 'node:assert/strict'
import { DatabaseSync } from 'node:sqlite'
import test from 'node:test'
import { cordOrientations } from './orientation.mjs'
import { recordDiagram } from './physical-diagram.mjs'
import { loadCollection } from './records.mjs'
import { thumbnail } from './thumbnail.mjs'

test('honors top classifications, negative levels and subsidiary direction', () => {
  const makeCord = (cord_id, okr_level, classification, parent_cord_id) => ({
    cord_id, okr_level, classification, parent_cord_id,
  })
  const directions = cordOrientations([
    makeCord('child', 2, null, 'top'),
    makeCord('grandchild', 3, null, 'child'),
    makeCord('top', 1, 'T'),
    makeCord('loop', 1, 'TPA'),
    makeCord('negative', -1),
    makeCord('ordinary', 1, 'PA'),
    makeCord('ordinary-child', 2, null, 'ordinary'),
  ])
  assert.deepEqual(Object.fromEntries(directions), {
    top: -1, child: -1, grandchild: -1, loop: -1, negative: -1, ordinary: 1, 'ordinary-child': 1,
  })
})

test('KH0002 matches the reference orientation in the measured SVG and gallery thumbnail', () => {
  const db = new DatabaseSync('data/quipus.sqlite', { readOnly: true })
  try {
    const { entries, palette } = loadCollection(db)
    const record = entries.find(({ quipu_id }) => quipu_id === 'QU0001').records[0]
    assert.equal(record.id, 'KH0002')
    assert.equal(record.cords.length, 31)
    const ascending = record.cords.filter((cord) => cord.orientation === 'up')
    assert.deepEqual(ascending.filter((cord) => cord.okr_level === 1).map((cord) => [
      cord.recorded_order, cord.total_value,
    ]), [[7, 101], [14, 93]])
    assert.deepEqual(ascending.filter((cord) => cord.okr_level > 1).map((cord) => [
      cord.parent_cord_id, cord.total_value,
    ]), [['as1_as9:cord:3059032', 6]])

    const { svg } = recordDiagram(record, palette)
    const verticalsInDrawing = new Set([...svg.matchAll(/d="M([\d.]+) (-?[\d.]+)L\1 (-?[\d.]+)"/g)]
      .map(([, , start, end]) => `${start}:${end}`))
    assert.deepEqual([...verticalsInDrawing].filter((span) => span.startsWith('0:-')), ['0:-252', '0:-80'])
    assert.match(svg, /d="M226 -148Q232 -148 232 -152L232 -212"/)
    assert.ok(!verticalsInDrawing.has('-148:-212'))
    assert.ok(verticalsInDrawing.has('0:244'))
    const rootAt = (end) => Number(svg.match(new RegExp(`d="M([\\d.]+) 0L\\1 ${end}"`))?.[1])
    assert.equal(rootAt(200) - rootAt(-252), 6.5 * 8)
    assert.match(svg, /d="M214 0L214 172"[^>]+stroke-width="0\.45"/)
    const spaced = recordDiagram(record, palette, { spread: true }).svg
    const axes = new Set([...spaced.matchAll(/d="M(?:[\d.]+ -?[\d.]+Q[\d.]+ -?[\d.]+ )?([\d.]+) (-?[\d.]+)L\1 (-?[\d.]+)"/g)]
      .map(([, x]) => Number(x)))
    const sortedAxes = [...axes].sort((a, b) => a - b)
    assert.equal(sortedAxes.length, 31)
    assert.ok(sortedAxes.every((x, i) => i === 0 || x - sortedAxes[i - 1] >= 11))
    assert.doesNotMatch(spaced, />10 cm</)
    assert.match(svg, />10 cm</)
    const preview = thumbnail([record], palette)
    const verticals = [...preview.matchAll(/M[\d.]+ ([\d.]+)V([\d.]+)/g)]
    assert.equal(verticals.length, 14)
    assert.equal(verticals.filter(([, start, end]) => Number(end) < Number(start)).length, 2)
  } finally {
    db.close()
  }
})
