import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { zipSync } from 'fflate'
import sharp from 'sharp'
import { brandText } from './brand-text.mjs'

const colors = { paper: '#f6f6f4', ink: '#191817', canvas: '#eeebe4', mark: '#9a5238', reverseMark: '#e5a48b' }
const logoVariants = ['symbol', 'lockup', 'wordmark']
const formats = ['svg', 'png', 'webp', 'jpg']
const surfaces = { light: { foreground: colors.ink, background: colors.paper }, dark: { foreground: colors.paper, background: colors.ink } }
const artwork = {
  'avatar-light': ['svg', 'png', 'webp'],
  'avatar-dark': ['svg', 'png', 'webp'],
  'cord-pattern': ['svg', 'png', 'webp'],
  'social-cover': ['png', 'webp', 'jpg'],
  'quipu-QU0006': ['svg', 'png', 'webp'],
  'quipu-QU0001': ['svg', 'png', 'webp'],
}
const url = (name, format) => `/brand-assets/open-quipu-${name}.${format}`
const svg = (width, height, body) => `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">${body}</svg>`
const rect = (width, height, color) => `<rect width="${width}" height="${height}" fill="${color}"/>`
const innerSvg = (markup) => markup.replace(/^<svg[^>]*>|\s*<\/svg>\s*$/g, '')

export async function buildBrand(output, diagrams) {
  const folder = join(output, 'brand-assets')
  await mkdir(folder, { recursive: true })
  const icon = await readFile('src/icon.svg', 'utf8')
  const wordmark = innerSvg(await readFile('src/brand-wordmark.svg', 'utf8'))
  const mark = (ink) => innerSvg(icon).replace(colors.ink, ink)
  const word = (ink, x, y, scale) => `<g transform="translate(${x} ${y}) scale(${scale})">${wordmark.replace(colors.ink, ink)}</g>`
  const archive = {}
  async function save(name, format, bytes) {
    const filename = url(name, format).split('/').at(-1)
    const buffer = Buffer.from(bytes)
    await writeFile(join(folder, filename), buffer)
    archive[filename] = buffer
  }

  async function exports(name, source, kinds, background, width) {
    const raster = await sharp(Buffer.from(source), { density: 144 }).resize({ width }).png().toBuffer()
    for (const kind of kinds) {
      if (kind === 'svg') await save(name, kind, source)
      if (kind === 'png') await save(name, kind, raster)
      if (kind === 'webp') await save(name, kind, await sharp(raster).webp({ lossless: true }).toBuffer())
      if (kind === 'jpg') await save(name, kind, await sharp(raster).flatten({ background }).jpeg({ quality: 95, chromaSubsampling: '4:4:4' }).toBuffer())
    }
    return raster
  }

  for (const [surface, { foreground, background }] of Object.entries(surfaces)) {
    const symbol = mark(foreground)
    const logos = {
      symbol: svg(32, 32, symbol),
      lockup: svg(172, 32, symbol + word(foreground, 40, 5, 0.024)),
      wordmark: svg(132, 32, word(foreground, 2, 5, 0.024)),
    }
    for (const variant of logoVariants) {
      await exports(`${variant}-${surface}`, logos[variant], formats, background, variant === 'symbol' ? 1024 : 1600)
    }
    const avatarMark = mark(surface === 'dark' ? colors.reverseMark : colors.mark)
    const avatar = svg(1024, 1024, rect(1024, 1024, background) + `<g transform="translate(224 224) scale(18)">${avatarMark}</g>`)
    await exports(`avatar-${surface}`, avatar, artwork[`avatar-${surface}`], background, 1024)
  }

  const pattern = svg(1440, 720, `${rect(1440, 720, colors.paper)}
    <defs><pattern id="knots" width="160" height="160" patternUnits="userSpaceOnUse">
      <g opacity=".24" transform="translate(20 20) scale(1.25)">${mark(colors.mark)}</g>
      <g opacity=".24" transform="translate(100 100) scale(1.25)">${mark(colors.mark)}</g>
    </pattern></defs>${rect(1440, 720, 'url(#knots)')}`)
  await exports('cord-pattern', pattern, artwork['cord-pattern'], colors.paper, 1440)

  for (const [id, diagram] of Object.entries(diagrams)) {
    await exports(`quipu-${id}`, diagram, artwork[`quipu-${id}`], colors.paper, 1600)
  }
  const cover = svg(1200, 630, `${rect(1200, 630, colors.paper)}
    <path d="M526 54H1146V576H526Z" fill="${colors.canvas}"/>
    <g transform="translate(54 172) scale(3.5)">${mark(colors.mark)}</g>
    ${word(colors.ink, 58, 309, 0.073)}
    <g transform="translate(522 171) scale(1.95)" fill="none" stroke-linecap="round">${innerSvg(diagrams.QU0006)}</g>`)
  const shareImage = await exports('social-cover', cover, artwork['social-cover'], colors.paper, 1200)
  archive['README.txt'] = Buffer.from(`Open Quipu · Brand kit\nhttps://openquipu.com/brand\n\nUse light files on light backgrounds and dark files on dark backgrounds.\nLogo SVG, PNG and WebP have transparent backgrounds. JPG includes its background.\nKeep the logo proportions and leave space around the mark.\n\nType: Space Grotesk. See OFL-Space-Grotesk.txt.\nIllustrations: schematic catalog views of QU0006 and QU0001, based on Open Khipu Repository 2.1.0.\nhttps://doi.org/10.5281/zenodo.18025748\n`)
  for (const [file, source] of Object.entries({
    'OFL-Space-Grotesk.txt': 'src/OFL-Space-Grotesk.txt',
    'LICENSE-Open-Quipu.txt': 'data/LICENSE',
    'LICENSE-OKR.txt': 'data/LICENSE-OKR.txt',
  })) archive[file] = await readFile(source)
  await writeFile(join(folder, 'open-quipu-brand-kit.zip'), zipSync(archive, { mtime: new Date('2026-01-01T12:00:00Z') }))
  return { icon, shareImage }
}

export function brandPage(lang) {
  const t = brandText[lang]
  const downloads = (name, kinds, label) => `<ul class="brand-downloads">${kinds.map((kind) => `<li><a href="${url(name, kind)}" download aria-label="${label} · ${kind.toUpperCase()}">${kind.toUpperCase()}</a></li>`).join('')}</ul>`
  return `<div class="brand-page">
    <section class="brand-hero">
      <p class="eyebrow"><span class="dot"></span>Open Quipu</p>
      <h1>${t.title}</h1>
      <p class="intro">${t.description}</p>
      <a class="brand-kit" href="${url('brand-kit', 'zip')}" download>${t.download} <span aria-hidden="true">↓</span></a>
    </section>
    <p class="brand-note">${t.formats}</p>
    ${['lockup', 'symbol', 'wordmark'].map((variant) => `<section class="brand-section">
      <h2>${t[variant]}</h2>
      <div class="brand-grid">${Object.keys(surfaces).map((surface) => {
        const name = `${variant}-${surface}`
        return `<figure class="brand-card">
          <div class="brand-preview brand-preview-${surface}"><img class="brand-preview-${variant}" src="${url(name, 'svg')}" alt=""></div>
          <figcaption>${t[surface]}${downloads(name, formats, `${t[variant]} · ${t[surface]}`)}</figcaption>
        </figure>`
      }).join('')}</div>
    </section>`).join('')}
    <section class="brand-section">
      <h2>${t.artwork}</h2>
      <div class="brand-grid">${Object.entries(artwork).map(([name, kinds]) => `<figure class="brand-card brand-artwork brand-artwork-${name}">
        <img src="${url(name, 'webp')}" alt="" loading="lazy">
        <figcaption>${t[name]}${downloads(name, kinds, t[name])}</figcaption>
      </figure>`).join('')}</div>
      <p class="brand-note">${t.credit} <a href="https://doi.org/10.5281/zenodo.18025748">Open Khipu Repository 2.1.0</a>.</p>
    </section>
    <section class="brand-section">
      <h2>${t.guidelines}</h2>
      <p class="brand-note">${t.usage}</p>
      <ul class="brand-palette">${['paper', 'ink', 'mark', 'reverseMark'].map((color) => `<li><span style="background:${colors[color]}" aria-hidden="true"></span>${t[color]} <code>${colors[color].toUpperCase()}</code></li>`).join('')}</ul>
      <p class="brand-type">Space Grotesk <span>· ${t.type}</span></p>
    </section>
  </div>`
}
