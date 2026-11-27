import {
  AmbientLight, Color, CylinderGeometry, DirectionalLight, InstancedMesh,
  MeshStandardMaterial, Object3D, OrthographicCamera, Scene, SphereGeometry, SRGBColorSpace, Vector3, WebGLRenderer,
} from 'three'
import { OrbitControls } from 'three/addons/controls/OrbitControls.js'

// The generated SVG uses only absolute move, line and quadratic commands for
// the artifact. The scale bar is outside these groups and stays in the SVG.
function pathSegments(path, emit) {
  const tokens = path.match(/[MLQ]|-?(?:\d+(?:\.\d+)?|\.\d+)/g) ?? []
  let x = 0, y = 0
  for (let i = 0; i < tokens.length;) {
    const command = tokens[i++]
    const a = Number(tokens[i++]), b = Number(tokens[i++])
    if (command === 'M') {
      x = a
      y = b
      continue
    }
    if (command === 'L') {
      emit(x, y, a, b)
      x = a
      y = b
      continue
    }
    if (command !== 'Q') break
    const endX = Number(tokens[i++]), endY = Number(tokens[i++])
    const originX = x, originY = y
    for (let step = 1; step <= 6; step++) {
      const t = step / 6, u = 1 - t
      const nextX = u * u * originX + 2 * u * t * a + t * t * endX
      const nextY = u * u * originY + 2 * u * t * b + t * t * endY
      emit(x, y, nextX, nextY)
      x = nextX
      y = nextY
    }
  }
}

function geometry(source) {
  const svg = new DOMParser().parseFromString(source, 'image/svg+xml').documentElement
  const [, , width, height] = svg.getAttribute('viewBox').split(/\s+/).map(Number)
  const segments = [], dots = []
  for (const group of svg.querySelectorAll(':scope > g')) {
    const offset = Number(group.getAttribute('transform').match(/^translate\(0 ([\d.]+)\)$/)?.[1] ?? 0)
    const translateY = height / 2 - offset
    for (const path of group.querySelectorAll('path')) {
      const layer = Number(path.getAttribute('data-layer') ?? 0)
      const thickness = Number(path.getAttribute('stroke-width')) * (1 + layer * 0.065)
      const dash = path.getAttribute('stroke-dasharray')?.split(/\s+/).map(Number)
      const color = path.getAttribute('stroke')
      const phaseShift = Number(path.getAttribute('stroke-dashoffset') ?? 0)
      let travelled = 0
      pathSegments(path.getAttribute('d'), (ax, ay, bx, by) => {
        const length = Math.hypot(bx - ax, by - ay)
        if (length < 0.001) return
        function add(from, to) {
          const sx = ax + (bx - ax) * from / length - width / 2
          const sy = translateY - ay - (by - ay) * from / length
          const ex = ax + (bx - ax) * to / length - width / 2
          const ey = translateY - ay - (by - ay) * to / length
          segments.push([sx, sy, ex, ey, thickness, color])
        }
        if (!dash?.[0] || !dash[1]) {
          add(0, length)
          return
        }
        const period = dash[0] + dash[1]
        for (let cursor = 0; cursor < length - 0.001;) {
          const phase = ((travelled + cursor + phaseShift) % period + period) % period
          const painted = phase < dash[0] - 0.0001
          const next = Math.min(length, cursor + Math.max(0.0001, (painted ? dash[0] : period) - phase))
          if (painted) add(cursor, next)
          cursor = next
        }
        travelled += length
      })
    }
    for (const circle of group.querySelectorAll('circle')) {
      if (circle.hasAttribute('stroke')) continue
      dots.push([
        Number(circle.getAttribute('cx')) - width / 2, translateY - Number(circle.getAttribute('cy')),
        Number(circle.getAttribute('r')), circle.getAttribute('fill'),
      ])
    }
  }
  if (!segments.length) throw new Error('No drawable cords')
  return { width, height, segments, dots }
}

export function createModel(stage, source, onLost) {
  const { width, height, segments, dots } = geometry(source)
  const canvas = document.createElement('canvas')
  const context = canvas.getContext('webgl2', { alpha: true, antialias: true })
  if (!context) throw new Error('WebGL 2 unavailable')
  const renderer = new WebGLRenderer({ canvas, context, alpha: true, antialias: true })
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2))
  canvas.setAttribute('aria-hidden', 'true')
  stage.append(canvas)

  const scene = new Scene()
  scene.add(new AmbientLight('#efe9de', 2.25))
  const key = new DirectionalLight('#ffe0b4', 3.4)
  key.position.set(-2, 4, 5)
  scene.add(key)
  const fill = new DirectionalLight('#a9c8ed', 1.6)
  fill.position.set(4, -3, -2)
  scene.add(fill)

  const material = new MeshStandardMaterial({ roughness: 0.58 })
  const tubes = new InstancedMesh(new CylinderGeometry(1, 1, 1, 8), material, segments.length)
  const knots = new InstancedMesh(new SphereGeometry(1, 8, 6), material, dots.length)
  const item = new Object3D()
  const up = new Vector3(0, 1, 0)
  const direction = new Vector3()
  const color = new Color()
  const hsl = {}
  function litColor(tint) {
    if (tint === '#27201a') return color.set('#f4e4c7')
    color.set(tint).getHSL(hsl, SRGBColorSpace)
    return color.setHSL(hsl.h, hsl.s, 0.48 + hsl.l * 0.42, SRGBColorSpace)
  }
  segments.forEach(([x, y, ex, ey, thickness, tint], i) => {
    direction.set(ex - x, ey - y, 0)
    const length = direction.length()
    item.position.set((x + ex) / 2, (y + ey) / 2, 0)
    item.quaternion.setFromUnitVectors(up, direction.normalize())
    item.scale.set(thickness / 2, length + 0.03, thickness / 2)
    item.updateMatrix()
    tubes.setMatrixAt(i, item.matrix)
    tubes.setColorAt(i, litColor(tint))
  })
  item.quaternion.identity()
  dots.forEach(([x, y, radius, tint], i) => {
    item.position.set(x, y, 0.6)
    item.scale.set(radius, radius, radius * 0.85)
    item.updateMatrix()
    knots.setMatrixAt(i, item.matrix)
    knots.setColorAt(i, litColor(tint))
  })
  scene.add(tubes, knots)

  const distance = Math.max(width, height) * 2
  const camera = new OrthographicCamera(-1, 1, 1, -1, 0.01, distance * 5)
  const controls = new OrbitControls(camera, canvas)
  controls.minZoom = 0.45
  controls.maxZoom = Math.max(24, Math.max(width, height) / 60)
  function draw() {
    renderer.render(scene, camera)
  }
  function fit() {
    controls.target.set(0, 0, 0)
    camera.position.set(distance * 0.23, distance * 0.12, distance)
    camera.zoom = 1
    camera.updateProjectionMatrix()
    controls.update()
    draw()
  }
  function resize() {
    const w = stage.clientWidth, h = stage.clientHeight
    if (!w || !h) return
    const aspect = w / h
    const halfHeight = Math.max(height, width / aspect) * 0.55
    camera.left = -halfHeight * aspect
    camera.right = -camera.left
    camera.top = halfHeight
    camera.bottom = -halfHeight
    camera.updateProjectionMatrix()
    renderer.setSize(w, h, false)
    draw()
  }
  const resizeObserver = new ResizeObserver(resize)
  resizeObserver.observe(stage)
  function onContextLost(event) {
    event.preventDefault()
    onLost()
  }
  canvas.addEventListener('webglcontextlost', onContextLost)
  controls.addEventListener('change', draw)
  function destroy() {
    resizeObserver.disconnect()
    canvas.removeEventListener('webglcontextlost', onContextLost)
    controls.removeEventListener('change', draw)
    controls.dispose()
    for (const mesh of [tubes, knots]) {
      mesh.dispose()
      mesh.geometry.dispose()
    }
    material.dispose()
    renderer.dispose()
    renderer.forceContextLoss()
    canvas.remove()
  }
  try {
    fit()
    resize()
  } catch (error) {
    destroy()
    throw error
  }
  return {
    fit, destroy,
    zoom(factor) {
      camera.zoom = Math.min(controls.maxZoom, Math.max(controls.minZoom, camera.zoom * factor))
      camera.updateProjectionMatrix()
      draw()
    },
    rotate(horizontal, vertical) {
      controls.rotateLeft(horizontal * 0.17)
      controls.rotateUp(vertical * 0.17)
    },
  }
}
