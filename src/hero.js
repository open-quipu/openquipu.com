import { Device } from '@vgpu/core'
import { geometry } from './model.js'
import shader from './hero.wgsl'

const stage = document.querySelector('[data-hero-model]')
const canvas = stage.querySelector('canvas')
const hint = stage.querySelector('[data-hero-hint]')

function mesh(source) {
  const { width, height, segments, dots, turns } = geometry(source)
  const unit = 1 / Math.max(width, height)
  const vertices = []
  const rgb = (tint) => [16, 8, 0].map((shift) => ((tint >> shift) & 255) / 255)

  function tube(ax, ay, bx, by, diameter, tints) {
    const length = Math.hypot(bx - ax, by - ay)
    const sideX = (by - ay) / length
    const sideY = (ax - bx) / length
    const radius = diameter * unit / 2
    const layers = Math.ceil(length / 24)
    const sides = 10
    function point(layer, side) {
      const along = layer / layers
      const angle = side / sides * Math.PI * 2
      const radial = Math.cos(angle)
      const nx = sideX * radial, ny = sideY * radial, nz = Math.sin(angle)
      return [(ax + (bx - ax) * along) * unit + nx * radius,
        (ay + (by - ay) * along) * unit + ny * radius, nz * radius,
        nx, ny, nz, ...tints[Math.floor(side / sides * tints.length) % tints.length]]
    }
    for (let i = 0; i < layers; i++) {
      for (let j = 0; j < sides; j++) {
        const a = point(i, j), b = point(i + 1, j), c = point(i + 1, j + 1), d = point(i, j + 1)
        vertices.push(...a, ...b, ...c, ...a, ...c, ...d)
      }
    }
  }
  const colors = (tint, ply = []) => [Number.parseInt(tint.slice(1), 16), ...ply.map((value) => value - 1)].map(rgb)
  for (const [ax, ay, bx, by, diameter, tint, , , , ply] of segments) {
    tube(ax, ay, bx, by, Math.max(3.4, diameter * 2.2), colors(tint, ply))
  }
  for (const [x, y, r, tint] of dots) tube(x, y - r, x, y + r, r * 4, colors(tint))
  for (const [ax, ay, bx, by, tint] of turns) tube(ax, ay, bx, by, 1.6, colors(tint))
  return new Float32Array(vertices)
}

async function showLiquid(source) {
  const adapter = await navigator.gpu?.requestAdapter({ powerPreference: 'low-power' })
  if (!adapter) throw new Error('No WebGPU adapter')
  const native = await adapter.requestDevice()
  const device = new Device(native, adapter.info)
  const context = canvas.getContext('webgpu')
  let depth, resize, request = 0
  const listeners = new AbortController()
  const on = (target, name, callback) => target.addEventListener(name, callback, { signal: listeners.signal })
  const stop = () => {
    listeners.abort()
    cancelAnimationFrame(request)
    resize?.disconnect()
    depth?.destroy()
    context?.unconfigure()
    device.dispose()
  }
  try {
    const format = navigator.gpu.getPreferredCanvasFormat()
    context.configure({ device: native, format, alphaMode: 'premultiplied' })
    const module = device.createShader(shader).gpu
    const pipeline = await native.createRenderPipelineAsync({
      layout: 'auto',
      vertex: {
        module, entryPoint: 'vertex',
        buffers: [{
          arrayStride: 36,
          attributes: [0, 1, 2].map((location) => ({ shaderLocation: location, offset: location * 12, format: 'float32x3' })),
        }],
      },
      fragment: { module, entryPoint: 'fragment', targets: [{ format }] },
      depthStencil: { format: 'depth24plus', depthWriteEnabled: true, depthCompare: 'less' },
    })
    const vertices = mesh(source)
    const vertexBuffer = device.createBuffer({ size: vertices.byteLength, usage: ['vertex', 'copy_dst'] })
    vertexBuffer.write(vertices)
    const params = device.createBuffer({ size: 32, usage: ['uniform', 'copy_dst'] })
    const bind = native.createBindGroup({
      layout: pipeline.getBindGroupLayout(0),
      entries: [{ binding: 0, resource: { buffer: params.gpu } }],
    })
    const pose = new Float32Array(8)
    const motion = matchMedia('(prefers-reduced-motion: reduce)')
    let yaw = -0.28, pitch = 0.12, targetYaw = yaw, targetPitch = pitch, wave = 0
    let drag, phase = 0, previous
    function schedule() {
      if (!request) request = requestAnimationFrame(draw)
    }
    function draw(now) {
      request = 0
      const ratio = Math.max(1.5, Math.min(devicePixelRatio, 2))
      const width = Math.max(1, Math.round(canvas.clientWidth * ratio))
      const height = Math.max(1, Math.round(canvas.clientHeight * ratio))
      if (!depth || canvas.width !== width || canvas.height !== height) {
        canvas.width = width
        canvas.height = height
        depth?.destroy()
        const size = [width, height]
        depth = native.createTexture({ size, format: 'depth24plus', usage: GPUTextureUsage.RENDER_ATTACHMENT })
      }
      const delta = Math.min(32, now - (previous ?? now - 16))
      previous = now
      const easing = motion.matches ? 1 : 1 - Math.exp(-delta / 60)
      yaw += (targetYaw - yaw) * easing
      pitch += (targetPitch - pitch) * easing
      wave = motion.matches ? 0 : wave * Math.exp(-delta / 240)
      phase += delta * 0.013
      pose.set([yaw, pitch, wave, phase, 1.9 * Math.min(1, height / width), 1.9 * Math.min(1, width / height)])
      params.write(pose)
      const encoder = native.createCommandEncoder()
      const pass = encoder.beginRenderPass({
        colorAttachments: [{ view: context.getCurrentTexture().createView(), clearValue: [0, 0, 0, 0], loadOp: 'clear', storeOp: 'store' }],
        depthStencilAttachment: { view: depth.createView(), depthClearValue: 1, depthLoadOp: 'clear', depthStoreOp: 'discard' },
      })
      pass.setPipeline(pipeline)
      pass.setBindGroup(0, bind)
      pass.setVertexBuffer(0, vertexBuffer.gpu)
      pass.draw(vertices.length / 9)
      pass.end()
      native.queue.submit([encoder.finish()])
      if (Math.abs(targetYaw - yaw) + Math.abs(targetPitch - pitch) > 0.001 || wave > 0.001) schedule()
    }
    const turn = (dx, dy, immediate = false) => {
      targetYaw = (targetYaw + dx) % (Math.PI * 2)
      if (targetYaw - yaw > Math.PI) yaw += Math.PI * 2
      if (yaw - targetYaw > Math.PI) yaw -= Math.PI * 2
      targetPitch = Math.max(-1.15, Math.min(1.15, targetPitch + dy))
      if (immediate) {
        yaw = targetYaw
        pitch = targetPitch
        wave = 0
      } else {
        wave = Math.min(0.12, wave + Math.hypot(dx, dy) * 0.22)
      }
      previous = undefined
      schedule()
    }
    on(canvas, 'pointerdown', (event) => {
      if (event.button !== 0 || drag) return
      drag = { id: event.pointerId, x: event.clientX, y: event.clientY }
      canvas.setPointerCapture(drag.id)
    })
    on(canvas, 'pointermove', (event) => {
      if (event.pointerId !== drag?.id) return
      turn((event.clientX - drag.x) * 0.012, (event.clientY - drag.y) * 0.012)
      Object.assign(drag, { x: event.clientX, y: event.clientY })
    })
    on(canvas, 'lostpointercapture', (event) => {
      if (event.pointerId === drag?.id) drag = undefined
    })
    on(canvas, 'keydown', (event) => {
      const directions = { ArrowLeft: [-0.18, 0], ArrowRight: [0.18, 0], ArrowUp: [0, -0.18], ArrowDown: [0, 0.18] }
      if (event.key === 'Home') turn(-0.28 - targetYaw, 0.12 - targetPitch, true)
      else if (Object.hasOwn(directions, event.key)) turn(...directions[event.key], true)
      else return
      event.preventDefault()
    })
    native.pushErrorScope('validation')
    draw(performance.now())
    const error = await native.popErrorScope()
    if (error) throw error
    await native.queue.onSubmittedWorkDone()
    stage.dataset.renderer = 'vgpu'
    canvas.tabIndex = 0
    hint.hidden = false
    resize = new ResizeObserver(schedule)
    resize.observe(canvas)
    return native.lost.then(() => {
      stop()
      canvas.tabIndex = -1
      stage.dataset.renderer = 'image'
      return showFallback(source)
    })
  } catch (error) {
    stop()
    throw error
  }
}

async function showFallback(source) {
  try {
    const { createModel } = await import(stage.dataset.fallback)
    const model = createModel(stage, source, () => {
      model.destroy()
      stage.dataset.renderer = 'image'
      hint.hidden = true
    })
    const fallbackCanvas = stage.lastElementChild
    fallbackCanvas.removeAttribute('aria-hidden')
    fallbackCanvas.setAttribute('role', 'img')
    fallbackCanvas.setAttribute('aria-label', canvas.getAttribute('aria-label'))
    fallbackCanvas.setAttribute('aria-describedby', 'hero-hint')
    fallbackCanvas.tabIndex = 0
    fallbackCanvas.addEventListener('keydown', (event) => {
      const directions = { ArrowLeft: [1, 0], ArrowRight: [-1, 0], ArrowUp: [0, 1], ArrowDown: [0, -1] }
      if (event.key === 'Home') model.fit()
      else if (Object.hasOwn(directions, event.key)) model.rotate(...directions[event.key])
      else return
      event.preventDefault()
    })
    stage.dataset.renderer = 'webgl'
    hint.hidden = false
  } catch {
    stage.dataset.renderer = 'image'
    hint.hidden = true
  }
}

const observer = new IntersectionObserver(async ([entry]) => {
  if (!entry.isIntersecting) return
  observer.disconnect()
  let source
  try {
    const response = await fetch(stage.dataset.heroModel)
    if (!response.ok) return
    source = await response.text()
  } catch { return }
  try {
    await showLiquid(source)
  } catch (error) {
    if (['localhost', '127.0.0.1'].includes(location.hostname)) console.warn('WebGPU hero:', error)
    await showFallback(source)
  }
})
observer.observe(stage)
