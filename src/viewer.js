const clamp = (value, min, max) => Math.min(max, Math.max(min, value))
let activeModel

for (const viewer of document.querySelectorAll('[data-viewer]')) {
  const stage = viewer.querySelector('.diagram-scroll')
  const svg = stage.querySelector('img')
  const width = Number(svg.getAttribute('width'))
  const height = Number(svg.getAttribute('height'))
  const toolbar = viewer.querySelector('.viewer-toolbar')
  const dock = viewer.querySelector('.viewer-dock')
  const caption = viewer.querySelector('.viewer-caption')
  const status = caption.querySelector('[data-status]')
  const buttons = Object.fromEntries([...viewer.querySelectorAll('button[data-action]')].map((button) => [button.dataset.action, button]))
  const pointers = new Map()
  let x = 0, y = 0, scale = 1, fitted = 1
  let model, loading

  function paint() {
    svg.style.transform = `translate(${x}px,${y}px) scale(${scale})`
  }

  function fit() {
    fitted = Math.min((stage.clientWidth - 32) / width, (stage.clientHeight - 32) / height, 1.5)
    if (fitted <= 0) return
    scale = fitted
    x = (stage.clientWidth - width * scale) / 2
    y = (stage.clientHeight - height * scale) / 2
    paint()
  }

  function zoom(factor, atX = stage.clientWidth / 2, atY = stage.clientHeight / 2) {
    const next = clamp(scale * factor, fitted * 0.6, Math.max(fitted * 12, 8))
    x = atX - (atX - x) * next / scale
    y = atY - (atY - y) * next / scale
    scale = next
  }

  function returnToSvg(message = '') {
    loading?.abort()
    loading = null
    model?.destroy()
    model = null
    if (activeModel === returnToSvg) activeModel = null
    svg.hidden = false
    stage.classList.remove('is-3d')
    viewer.classList.remove('has-model')
    buttons.svg.setAttribute('aria-pressed', 'true')
    buttons['3d'].setAttribute('aria-pressed', 'false')
    caption.querySelector('[data-hint="svg"]').hidden = false
    caption.querySelector('[data-hint="3d"]').hidden = true
    status.textContent = message
  }

  async function showModel() {
    if (model || loading) return
    activeModel?.()
    activeModel = returnToSvg
    pointers.clear()
    stage.classList.remove('is-dragging')
    const request = new AbortController()
    loading = request
    status.textContent = status.dataset.loading
    try {
      const [module, source] = await Promise.all([
        import('./model.js'),
        fetch(viewer.dataset.modelSrc, { signal: request.signal }).then((response) => {
          if (!response.ok) throw new Error('SVG unavailable')
          return response.text()
        }),
      ])
      if (request.signal.aborted) return
      model = module.createModel(stage, source, () => returnToSvg(status.dataset.error))
      svg.hidden = true
      stage.classList.add('is-3d')
      viewer.classList.add('has-model')
      buttons.svg.setAttribute('aria-pressed', 'false')
      buttons['3d'].setAttribute('aria-pressed', 'true')
      caption.querySelector('[data-hint="svg"]').hidden = true
      caption.querySelector('[data-hint="3d"]').hidden = false
      status.textContent = ''
    } catch {
      if (!request.signal.aborted) returnToSvg(status.dataset.error)
    } finally {
      if (loading === request) loading = null
    }
  }

  const actions = {
    svg: () => returnToSvg(),
    '3d': showModel,
    fit: () => model ? model.fit() : fit(),
    plus: () => model ? model.zoom(1.3) : (zoom(1.3), paint()),
    minus: () => model ? model.zoom(1 / 1.3) : (zoom(1 / 1.3), paint()),
    fullscreen: async () => {
      try {
        if (document.fullscreenElement === viewer) await document.exitFullscreen()
        else await viewer.requestFullscreen()
      } catch {
        status.textContent = status.dataset.fullscreenError
      }
    },
  }
  if (document.fullscreenEnabled && viewer.requestFullscreen) buttons.fullscreen.hidden = false
  viewer.addEventListener('fullscreenchange', () => {
    buttons.fullscreen.setAttribute('aria-pressed', String(document.fullscreenElement === viewer))
  })
  for (const [action, button] of Object.entries(buttons)) {
    button.addEventListener('click', actions[action])
  }

  stage.addEventListener('pointerdown', (event) => {
    if (model || event.button !== 0 || pointers.size >= 2) return
    pointers.set(event.pointerId, { x: event.clientX, y: event.clientY })
    stage.setPointerCapture(event.pointerId)
    stage.classList.add('is-dragging')
  })
  stage.addEventListener('pointermove', (event) => {
    const old = pointers.get(event.pointerId)
    if (!old || model) return
    const current = { x: event.clientX, y: event.clientY }
    const other = [...pointers.entries()].find(([id]) => id !== event.pointerId)?.[1]
    if (other) {
      const box = stage.getBoundingClientRect()
      const before = Math.hypot(old.x - other.x, old.y - other.y)
      const after = Math.hypot(current.x - other.x, current.y - other.y)
      if (before > 2 && after > 2) {
        zoom(after / before, (old.x + other.x) / 2 - box.left, (old.y + other.y) / 2 - box.top)
      }
    }
    const divisor = other ? 2 : 1
    x += (current.x - old.x) / divisor
    y += (current.y - old.y) / divisor
    pointers.set(event.pointerId, current)
    paint()
  })
  stage.addEventListener('lostpointercapture', (event) => {
    pointers.delete(event.pointerId)
    if (!pointers.size) stage.classList.remove('is-dragging')
  })
  stage.addEventListener('wheel', (event) => {
    if (model || !(event.ctrlKey || event.metaKey)) return
    event.preventDefault()
    const box = stage.getBoundingClientRect()
    const units = event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? stage.clientHeight : 1
    zoom(Math.exp(clamp(-event.deltaY * units * 0.003, -0.55, 0.55)), event.clientX - box.left, event.clientY - box.top)
    paint()
  }, { passive: false })

  stage.addEventListener('keydown', (event) => {
    const key = event.key
    if (key === '+' || key === '=') actions.plus()
    else if (key === '-') actions.minus()
    else if (key === '0' || key === 'Home') actions.fit()
    else if (['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(key)) {
      const dx = key === 'ArrowLeft' ? 1 : key === 'ArrowRight' ? -1 : 0
      const dy = key === 'ArrowUp' ? 1 : key === 'ArrowDown' ? -1 : 0
      if (model) model.rotate(dx, dy)
      else {
        x += dx * 36
        y += dy * 36
        paint()
      }
    } else return
    event.preventDefault()
  })
  new ResizeObserver(fit).observe(stage)
  stage.classList.add('is-interactive')
  fit()
  toolbar.hidden = false
  dock.hidden = false
  caption.hidden = false
}
