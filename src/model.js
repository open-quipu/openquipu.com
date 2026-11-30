import {
  Color, CylinderGeometry, DirectionalLight, HemisphereLight, InstancedBufferAttribute, InstancedMesh,
  MeshStandardMaterial, Object3D, OrthographicCamera, Scene, SphereGeometry, TorusGeometry, Vector3, WebGLRenderer,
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

export function geometry(source) {
  const svg = new DOMParser().parseFromString(source, 'image/svg+xml').documentElement
  const [, , width, height] = svg.getAttribute('viewBox').split(/\s+/).map(Number)
  const segments = [], dots = [], turns = []
  for (const group of svg.querySelectorAll(':scope > g')) {
    const offset = Number(group.getAttribute('transform').match(/^translate\(0 ([\d.]+)\)$/)?.[1] ?? 0)
    const translateY = height / 2 - offset
    for (const path of group.querySelectorAll('path')) {
      const layer = Number(path.getAttribute('data-layer') ?? 0)
      const thickness = Number(path.getAttribute('stroke-width')) * (1 + layer * 0.065)
      const dash = path.getAttribute('stroke-dasharray')?.split(/\s+/).map(Number)
      const color = path.getAttribute('stroke')
      const ply = path.getAttribute('data-ply')?.split(' ').map((hex) => Number.parseInt(hex.slice(1), 16) + 1) ?? []
      const twist = Number(path.parentElement.getAttribute('data-twist'))
      const nap = Number(path.parentElement.getAttribute('data-nap'))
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
          if (path.hasAttribute('data-turns')) turns.push([sx, sy, ex, ey, color])
          else segments.push([sx, sy, ex, ey, thickness, color, twist, nap, travelled + from, ply])
        }
        if (!dash?.[0] || !dash[1]) {
          add(0, length)
          travelled += length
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
  return { width, height, segments, dots, turns }
}

function yarnMaterial() {
  const material = new MeshStandardMaterial({ roughness: 0.92 })
  // Work in cord-local UVs so texture scales with diameter and the helix follows the recorded ply.
  material.onBeforeCompile = (shader) => {
    shader.vertexShader = `
      attribute vec4 yarn;
      attribute vec4 plyColors;
      varying vec3 vYarnUV;
      varying float vNap;
      flat varying vec4 vPlyColors;
    ` + shader.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
      vYarnUV = vec3(uv.x, uv.y * yarn.x + yarn.y, yarn.z);
      vNap = yarn.w;
      vPlyColors = plyColors;
    `)
    shader.fragmentShader = `
      varying vec3 vYarnUV;
      varying float vNap;
      flat varying vec4 vPlyColors;
      vec3 unpackPly(float packedColor) {
        float rgb = packedColor - 1.0;
        vec3 srgb = mod(floor(rgb / vec3(65536.0, 256.0, 1.0)), 256.0) / 255.0;
        return mix(srgb / 12.92, pow((srgb + 0.055) / 1.055, vec3(2.4)), step(0.04045, srgb));
      }
      vec3 yarnWave(float cycles) {
        vec2 stepUV = vec2(dFdx(cycles), dFdy(cycles));
        float angle = 6.2831853 * cycles;
        // Suppress details smaller than a pixel; return brightness and the height derivatives.
        float filterWeight = 1.0 - smoothstep(0.18, 0.5, abs(stepUV.x) + abs(stepUV.y));
        return filterWeight * vec3(cos(angle), -6.2831853 * sin(angle) * stepUV);
      }
    ` + shader.fragmentShader.replace('#include <color_fragment>', `#include <color_fragment>
      float wind = vYarnUV.x + 0.5 * vYarnUV.y * vYarnUV.z;
      vec4 present = step(vec4(0.5), vPlyColors);
      float count = 1.0 + dot(present, vec4(1.0));
      float bands = wind * count;
      float band = fract(wind) * count;
      float pixel = clamp(fwidth(bands), 0.02, 0.5);
      if (count > 1.0) {
        vec3 base = diffuseColor.rgb;
        vec3 blended = base;
        vec3 average = base;
        for (int i = 0; i < 4; i++) {
          if (vPlyColors[i] < 0.5) break;
          float start = float(i + 1);
          vec3 tint = unpackPly(vPlyColors[i]);
          float coverage = smoothstep(start - pixel, start + pixel, band)
            - smoothstep(start + 1.0 - pixel, start + 1.0 + pixel, band);
          // Wrap the last strand without leaving a seam at the cylinder's UV origin.
          if (start + 1.0 == count) coverage += 1.0 - smoothstep(-pixel, pixel, band);
          blended += coverage * (tint - base);
          average += tint;
        }
        diffuseColor.rgb = mix(blended, average / count, smoothstep(0.3, 1.0, fwidth(bands)));
      }
      float helix = wind * 2.0;
      vec3 ply = yarnWave(helix);
      vec3 grain = yarnWave(vYarnUV.x * 9.0 - vYarnUV.y * vYarnUV.z * 1.37 + 0.28 * sin(vYarnUV.y * 6.0));
      vec3 flecks = yarnWave(vYarnUV.x * 13.0 + vYarnUV.y * 3.71);
      vec2 heightGradient = 0.58 * ply.yz + 0.18 * grain.yz + mix(0.05, 0.19, vNap) * flecks.yz;
      diffuseColor.rgb *= 1.0 + 0.26 * ply.x + 0.15 * grain.x + mix(0.07, 0.13, vNap) * flecks.x;
    `).replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
      vec3 tangentX = dFdx(-vViewPosition);
      vec3 tangentY = dFdy(-vViewPosition);
      vec3 gradientX = cross(tangentY, normal);
      vec3 gradientY = cross(normal, tangentX);
      float det = dot(tangentX, gradientX);
      vec3 gradient = sign(det) * (heightGradient.x * gradientX + heightGradient.y * gradientY);
      normal = normalize(max(abs(det), 0.000001) * normal - 0.065 * gradient);
    `)
  }
  return material
}

export function createModel(stage, source, onLost) {
  const { width, height, segments, dots, turns } = geometry(source)
  const canvas = document.createElement('canvas')
  const context = canvas.getContext('webgl2', { alpha: true, antialias: true })
  if (!context) throw new Error('WebGL 2 unavailable')
  const renderer = new WebGLRenderer({ canvas, context, alpha: true, antialias: true })
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2))
  canvas.setAttribute('aria-hidden', 'true')
  stage.append(canvas)

  const scene = new Scene()
  scene.add(new HemisphereLight('#f2ede5', '#827269', 2.0))
  const key = new DirectionalLight('#fff0d9', 2.9)
  key.position.set(-4, 5, 5)
  scene.add(key)
  const fill = new DirectionalLight('#dbe3ec', 1.5)
  fill.position.set(4, -3, -2)
  scene.add(fill)

  const material = yarnMaterial()
  const knotMaterial = new MeshStandardMaterial({ roughness: 0.94 })
  const tubeGeometry = new CylinderGeometry(1, 1, 1, 12)
  const yarn = new InstancedBufferAttribute(new Float32Array(segments.length * 4), 4)
  const plyColors = new InstancedBufferAttribute(new Float32Array(segments.length * 4), 4)
  tubeGeometry.setAttribute('yarn', yarn)
  tubeGeometry.setAttribute('plyColors', plyColors)
  const tubes = new InstancedMesh(tubeGeometry, material, segments.length)
  const knots = new InstancedMesh(new SphereGeometry(1, 10, 8), knotMaterial, dots.length)
  const coils = new InstancedMesh(new TorusGeometry(0.78, 0.35, 6, 12), knotMaterial, turns.length)
  const item = new Object3D()
  const up = new Vector3(0, 1, 0)
  const direction = new Vector3()
  const color = new Color()
  segments.forEach(([x, y, ex, ey, thickness, tint, twist, nap, offset, ply], i) => {
    direction.set(ex - x, ey - y, 0)
    const length = direction.length()
    item.position.set((x + ex) / 2, (y + ey) / 2, 0)
    item.quaternion.setFromUnitVectors(up, direction.normalize())
    item.scale.set(thickness / 2, length + 0.03, thickness / 2)
    item.updateMatrix()
    tubes.setMatrixAt(i, item.matrix)
    tubes.setColorAt(i, color.set(tint))
    const pitch = Math.max(0.8, thickness * 2.6)
    yarn.setXYZW(i, length / pitch, (offset / pitch + (x * 0.137) % 1) % 1, twist, nap)
    plyColors.setXYZW(i, ply[0] ?? 0, ply[1] ?? 0, ply[2] ?? 0, ply[3] ?? 0)
  })
  item.quaternion.identity()
  dots.forEach(([x, y, radius, tint], i) => {
    item.position.set(x, y, 0)
    item.scale.set(radius, radius, radius * 0.85)
    item.updateMatrix()
    knots.setMatrixAt(i, item.matrix)
    knots.setColorAt(i, color.set(tint))
  })
  const torusAxis = new Vector3(0, 0, 1)
  turns.forEach(([x, y, ex, ey, tint], i) => {
    direction.set(y - ey, ex - x, 0)
    const radius = direction.length() / 2
    item.position.set((x + ex) / 2, (y + ey) / 2, 0)
    item.quaternion.setFromUnitVectors(torusAxis, direction.normalize())
    item.scale.set(radius, radius, radius * 0.62)
    item.updateMatrix()
    coils.setMatrixAt(i, item.matrix)
    coils.setColorAt(i, color.set(tint))
  })
  scene.add(tubes, knots, coils)

  const distance = Math.max(width, height) * 2
  const camera = new OrthographicCamera(-1, 1, 1, -1, 0.01, distance * 5)
  const controls = new OrbitControls(camera, canvas)
  controls.zoomToCursor = true
  controls.minZoom = 0.45
  controls.maxZoom = Math.max(64, Math.max(width, height) / 20)
  function draw() {
    renderer.render(scene, camera)
  }
  function fit() {
    controls.target.set(0, 0, 0)
    camera.position.set(distance * 0.08, distance * 0.06, distance)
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
    for (const mesh of [tubes, knots, coils]) {
      mesh.dispose()
      mesh.geometry.dispose()
    }
    material.dispose()
    knotMaterial.dispose()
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
