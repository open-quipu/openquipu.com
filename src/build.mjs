import { createHash } from 'node:crypto'
import { execFileSync } from 'node:child_process'
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { recordDiagram } from './physical-diagram.mjs'
import { thumbnail } from './thumbnail.mjs'
import { loadCollection } from './records.mjs'
import { locales } from './text.mjs'
import { brandPage, buildBrand } from './brand.mjs'
import { brandText } from './brand-text.mjs'
import { quipuViewer, researchSection, searchInput } from './ui.jsx'

const origin = 'https://openquipu.com'
const sourceCommit = '455efc485496bf5e0836119e5806ad2c9ce881e8'
const organization = 'https://github.com/open-quipu'
const repository = `${organization}/quipus`
const dataSource = `${repository}/tree/${sourceCommit}`
const rawData = `https://raw.githubusercontent.com/open-quipu/quipus/${sourceCommit}`
const upstream = 'https://doi.org/10.5281/zenodo.18025748'
const codeSource = `${organization}/openquipu.com`
const database = 'data/quipus.sqlite'
const output = 'dist'
const itemsPerPage = 24
const languages = Object.keys(locales)
const escaped = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }
const escape = (value) => String(value ?? '').replace(/[&<>"']/g, (character) => escaped[character])
const hash = (value) => createHash('sha256').update(value).digest('hex')
const count = (amount, lang) => new Intl.NumberFormat(lang).format(amount)
const number = (amount, singular, plural, lang) => `${count(amount, lang)} ${amount === 1 ? singular : plural}`
const localized = (lang, path) => lang === 'es' ? path : `/${lang}${path === '/' ? '' : path}`
const detailPath = (id) => `/quipus/${id}`
const catalogPath = (page) => page === 1 ? '/' : `/page/${page}`
const asset = (file) => `/assets/${file}`

const checksum = hash(await readFile(database))
if (checksum !== '0bc8c303f72bf0fd4dd5c714f5283499e906ab11b8f007e3daaf20ac153d6fd5') {
  throw new Error('Database checksum does not match the pinned Open Quipu snapshot.')
}

const db = new DatabaseSync(database, { readOnly: true })
const { entries: quipus, palette, registryCount } = loadCollection(db)
const accessions = new Map(db.prepare('SELECT okr_id, collection_number FROM okr_registry').all()
  .map(({ okr_id, collection_number }) => [okr_id, collection_number]))
db.close()
const photographs = JSON.parse(await readFile('data/photographs.json', 'utf8'))
for (const [id, photo] of Object.entries(photographs)) {
  if (!/^KH\d{4}$/.test(id) || !photo.registryAccession || accessions.get(id) !== photo.registryAccession) {
    throw new Error(`Photograph accession does not match the pinned registry: ${id}`)
  }
}
const byId = new Map(quipus.map((quipu) => [quipu.quipu_id, quipu]))
const cordCount = quipus.reduce((total, entry) => total + entry.count, 0)
const renderable = (record) => record.cords.length || record.primary?.some(({ lengthCm }) => lengthCm > 0) || record.sleeves?.length
const pageCount = Math.ceil(quipus.length / itemsPerPage)
await rm(output, { recursive: true, force: true })
for (const dir of ['assets', 'assets/diagrams', 'assets/records', 'assets/thumbs', ...languages.flatMap((lang) => [
  localized(lang, '/quipus').slice(1), localized(lang, '/page').slice(1),
])]) {
  await mkdir(join(output, dir), { recursive: true })
}

async function fingerprint(name, extension, contents) {
  const file = `${name}.${hash(contents).slice(0, 12)}.${extension}`
  await writeFile(join(output, 'assets', file), contents)
  return asset(file)
}

for (const [id, photo] of Object.entries(photographs)) {
  photo.src = await fingerprint(`photo-${id}`, 'webp', await readFile(`data/photographs/${id}.webp`))
}

const stylesheet = await fingerprint('site', 'css', execFileSync('tailwindcss', ['-i', 'src/site.css', '--minify']))
const modelScript = await fingerprint('model', 'js', execFileSync('esbuild', [
  'src/model.js', '--bundle', '--minify', '--format=esm', '--legal-comments=inline',
]))
const viewerScript = await fingerprint('viewer', 'js', (await readFile('src/viewer.js', 'utf8')).replace('./model.js', modelScript))
await writeFile(join(output, 'assets', 'space-grotesk-latin-v22.woff2'), await readFile('src/space-grotesk-latin-v22.woff2'))
await fingerprint('ofl-space-grotesk', 'txt', await readFile('src/OFL-Space-Grotesk.txt'))
const searchScript = await fingerprint('search', 'js', await readFile('src/search.js'))
const license = await fingerprint('license', 'txt', await readFile('data/LICENSE'))
const okrLicense = await fingerprint('license-okr', 'txt', await readFile('data/LICENSE-OKR.txt'))
const assetsVersion = `${sourceCommit.slice(0, 8)}-${hash(Buffer.concat(await Promise.all(
  ['physical-diagram', 'thumbnail', 'records', 'orientation', 'build'].map((file) => readFile(`src/${file}.mjs`)),
))).slice(0, 10)}`
// Keep the recorded hues, but darken pale swatches for the light viewer canvas.
const displayPalette = new Map([...palette].map(([code, hex]) => {
  const channels = hex.slice(1).match(/../g).map((channel) => Number.parseInt(channel, 16))
  const luminance = (rgb) => rgb.reduce((total, value, i) => {
    const s = value / 255
    return total + [0.2126, 0.7152, 0.0722][i] * (s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4)
  }, 0)
  while ((luminance([241, 238, 231]) + 0.05) / (luminance(channels) + 0.05) < 4) {
    channels.forEach((channel, i) => { channels[i] = Math.floor(channel * 0.96) })
  }
  return [code, `#${channels.map((channel) => channel.toString(16).padStart(2, '0')).join('')}`]
}))
const brandDiagrams = Object.fromEntries(['QU0006', 'QU0001'].map((id) => [id, thumbnail(byId.get(id).records, displayPalette)]))
const brand = await buildBrand(output, brandDiagrams)
const icon = await fingerprint('icon', 'svg', brand.icon)
const ogImage = await fingerprint('openquipu', 'png', brand.shareImage)
for (const quipu of quipus) {
  const id = quipu.quipu_id
  const thumb = `thumbs/${id}.${assetsVersion}.svg`
  quipu.image = asset(thumb)
  await writeFile(join(output, 'assets', thumb), thumbnail(quipu.records, displayPalette))
  for (const record of quipu.records.filter(({ source }) => source)) {
    const json = `records/${id}-${record.id}.${assetsVersion}.json`
    await writeFile(join(output, 'assets', json), JSON.stringify({ quipuId: id, ...record }))
    record.data = asset(json)
    if (renderable(record)) {
      const { svg, ...diagram } = recordDiagram(record, displayPalette)
      const file = `diagrams/${id}-${record.id}.${assetsVersion}.svg`
      await writeFile(join(output, 'assets', file), svg)
      const { svg: spacedSvg } = recordDiagram(record, displayPalette, { spread: true })
      const spaced = `diagrams/${id}-${record.id}.spread.${assetsVersion}.svg`
      await writeFile(join(output, 'assets', spaced), spacedSvg)
      const { svg: modelSvg } = recordDiagram(record, palette, { textured: true })
      const model = `diagrams/${id}-${record.id}.fiber.${assetsVersion}.svg`
      await writeFile(join(output, 'assets', model), modelSvg)
      record.diagram = { ...diagram, path: asset(file), spaced: asset(spaced), model: asset(model) }
    }
  }
}

const searchIndex = await fingerprint('collection', 'json', JSON.stringify(quipus.map((quipu) => [
  quipu.quipu_id, quipu.alias ?? '', quipu.museum ?? '', quipu.provenance ?? '',
  quipu.records.map(({ id }) => id).join(' '), quipu.count, quipu.image,
])))

function alternates(path) {
  return [...languages, 'x-default'].map((lang) => [lang, origin + localized(lang === 'x-default' ? 'es' : lang, path)])
}

function footer(lang) {
  const text = locales[lang]
  const home = localized(lang, '/')
  return `<footer class="footer">
  <div class="shell footer-content">
    <div class="footer-intro">
      <a class="brand footer-brand" href="${home}"><img src="${icon}" width="32" height="32" alt="">Open Quipu</a>
      <p>${text.footerMission}</p>
    </div>
    <nav aria-labelledby="footer-explore">
      <h2 id="footer-explore">${text.explore}</h2>
      <ul>
        <li><a href="${home}#collection">${text.collection}</a></li>
        <li><a href="${home}#research">${text.about}</a></li>
        <li><a href="${localized(lang, '/brand')}">${brandText[lang].title}</a></li>
        <li><a href="${organization}">${text.organization}</a></li>
        <li><a href="${codeSource}">${text.code}</a></li>
      </ul>
    </nav>
    <nav aria-labelledby="footer-research">
      <h2 id="footer-research">${text.researchLinks}</h2>
      <ul>
        <li><a href="${dataSource}">${text.source}</a></li>
        <li><a href="${organization}/quipus-processing">${text.processing}</a></li>
        <li><a href="${upstream}">Open Khipu Repository</a></li>
      </ul>
    </nav>
  </div>
</footer>`
}

function layout({ lang, path, title, description, body, catalog = false, hasViewer = false, notFound = false, schema }) {
  const text = locales[lang]
  const url = origin + localized(lang, path)
  return `<!doctype html>
<html lang="${lang}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escape(title)}</title>
<meta name="description" content="${escape(description)}">
${notFound ? '<meta name="robots" content="noindex">' : `<link rel="canonical" href="${url}">
${alternates(path).map(([code, href]) => `<link rel="alternate" hreflang="${code}" href="${href}">`).join('\n')}
<meta property="og:site_name" content="Open Quipu">
<meta property="og:type" content="website">
<meta property="og:locale" content="${text.og}">
${languages.filter((code) => code !== lang).map((code) => `<meta property="og:locale:alternate" content="${locales[code].og}">`).join('\n')}
<meta property="og:title" content="${escape(title)}">
<meta property="og:description" content="${escape(description)}">
<meta property="og:url" content="${url}">
<meta property="og:image" content="${origin + ogImage}">
<meta property="og:image:width" content="1200">
<meta property="og:image:height" content="630">
<meta property="og:image:alt" content="Open Quipu · ${text.diagram}">
<meta name="twitter:card" content="summary_large_image">
<script type="application/ld+json">${JSON.stringify(schema).replace(/</g, '\\u003c')}</script>`}
<link rel="icon" href="${icon}" type="image/svg+xml">
<link rel="stylesheet" href="${stylesheet}">
${catalog ? `<script src="${searchScript}" defer></script>` : ''}
${hasViewer ? `<script type="module" src="${viewerScript}"></script>` : ''}
</head>
<body>
<a class="skip" href="#main">${text.skip}</a>
<header class="shell top">
  <a class="brand" href="${localized(lang, '/')}"><img src="${icon}" width="26" height="26" alt="">Open Quipu</a>
  <nav class="languages" aria-label="${text.language}">
    ${languages.map((code) => {
      const abbreviation = code.toUpperCase()
      return `<a href="${localized(code, path)}" hreflang="${code}" lang="${code}" aria-label="${abbreviation} · ${locales[code].name}"${code === lang ? ' aria-current="page"' : ''}>${abbreviation}</a>`
    }).join('')}
  </nav>
</header>
<main class="shell" id="main">${body}</main>
${footer(lang)}
</body>
</html>`
}

function card(quipu, lang, index) {
  const text = locales[lang]
  return `<li><a class="card" href="${localized(lang, detailPath(quipu.quipu_id))}">
    <img src="${quipu.image}" width="320" height="142" alt=""${index >= 6 ? ' loading="lazy"' : ''} decoding="async">
    <div class="card-label"><strong>${quipu.quipu_id}</strong><span>${quipu.count ? number(quipu.count, text.cord.toLowerCase(), text.cords, lang) : text.noCords}</span></div>
    ${quipu.alias ? `<div class="card-alias">${escape(quipu.alias)}</div>` : ''}
  </a></li>`
}

function gallery(lang, page) {
  const text = locales[lang]
  const path = catalogPath(page)
  const entries = quipus.slice((page - 1) * itemsPerPage, page * itemsPerPage)
  const featured = byId.get('QU0006')
  const heroImage = featured.records[0].diagram
  const intro = page === 1
    ? `<section class="hero"><div>
        <p class="eyebrow"><span class="dot"></span>${text.archive}</p>
        <h1>${text.title}</h1><p class="intro">${text.intro}</p>
        <p class="counts">${count(quipus.length, lang)} ${text.inventory}<span aria-hidden="true">/</span>${count(cordCount, lang)} ${text.cords}</p>
      </div><a class="hero-diagram" href="${localized(lang, detailPath(featured.quipu_id))}">
        <img src="${heroImage.path}" width="${heroImage.width}" height="${heroImage.height}" alt="" fetchpriority="high">
        <span>${featured.quipu_id} <span aria-hidden="true">↗</span></span>
      </a></section>`
    : `<section class="subhead"><h1>${text.title}</h1><p>${text.page} ${page} ${text.of} ${pageCount}</p></section>`
  const pageTitle = page === 1 ? text.title : `${text.title} · ${text.page} ${page}`
  const research = page === 1 ? researchSection({
    text, organization, repository, dataSource, sourceCommit, upstream,
    registryCount: count(registryCount, lang),
    sqlite: `${rawData}/large/quipus.sqlite`,
    csv: `${dataSource}/large/csv`,
  }) : ''
  return layout({
    lang, path, title: `${pageTitle} | Open Quipu`, description: page === 1 ? text.intro : `${pageTitle}. ${text.intro}`,
    catalog: true, schema: { '@context': 'https://schema.org', '@type': 'CollectionPage', name: pageTitle, inLanguage: lang, url: origin + localized(lang, path) },
    body: `${intro}
<section class="collection" id="collection" aria-labelledby="collection-title">
  <div class="collection-head">
    <h2 id="collection-title">${text.collection}</h2>
    <form hidden role="search" class="search" data-index="${searchIndex}" data-prefix="${lang === 'es' ? '' : `/${lang}`}"
      data-searching="${text.searching}" data-results="${text.results}" data-empty="${text.noResults}" data-error="${text.searchError}"
      data-cord="${text.cord.toLowerCase()}" data-cords="${text.cords}" data-no-cords="${text.noCords}">
      <label for="search">${text.search}</label>
      ${searchInput(text.placeholder)}
    </form>
  </div>
  <p class="search-status" role="status" id="search-status" hidden></p>
  <ul class="quipu-grid" id="search-results" hidden></ul>
  <div id="catalog">
    <ul class="quipu-grid">${entries.map((quipu, i) => card(quipu, lang, i)).join('')}</ul>
    <nav class="pagination" aria-label="${text.pagination}">
      ${page > 1 ? `<a rel="prev" href="${localized(lang, catalogPath(page - 1))}">← ${text.previous}</a>` : '<span></span>'}
      <span>${text.page} ${page} ${text.of} ${pageCount}</span>
      ${page < pageCount ? `<a rel="next" href="${localized(lang, catalogPath(page + 1))}">${text.next} →</a>` : '<span></span>'}
    </nav>
  </div>
</section>
${research}`,
  })
}

function cordTable(cords, lang) {
  const text = locales[lang]
  const rows = new Map(cords.map(({ cord_id }, i) => [cord_id, i + 1]))
  const measure = (value) => Number.isFinite(value) ? count(value, lang) : '—'
  const headings = [text.cord, text.order, text.level, text.parent, text.orientation, text.length, text.attachment,
    text.thickness, text.material, text.color, text.knots, text.value]
  return `<details class="cord-data"><summary>${text.table}</summary>
    <div class="table-scroll" role="region" aria-label="${text.table}" tabindex="0"><table>
      <thead><tr>${headings.map((label) => `<th scope="col">${label}</th>`).join('')}</tr></thead>
      <tbody>${cords.map((cord) => `<tr><th scope="row" title="${escape(cord.cord_id)}">${rows.get(cord.cord_id)}</th>
        <td>${cord.recorded_order ?? '—'}</td><td>${cord.okr_level}</td><td>${rows.get(cord.parent_cord_id) ?? '—'}</td>
        <td>${cord.orientation === 'up' ? text.up : text.down}${cord.classification ? ` · ${escape(cord.classification)}` : ''}</td>
        <td>${measure(cord.lengthCm)}</td><td>${measure(cord.attachCm)}</td><td>${measure(cord.thicknessMm)}</td>
        <td>${escape([cord.fiber, cord.twist, cord.termination].filter(Boolean).join(' · ') || '—')}</td>
        <td>${escape(cord.color_pattern || cord.colors.map((row) => row.label || row.codes.filter(Boolean).join('/')).filter(Boolean).join(' | ') || '—')}</td>
        <td>${count(cord.knotGroups.reduce((sum, group) => sum + (group.knots.length || group.count || 0), 0), lang)}</td>
        <td>${cord.total_value ?? text.values[cord.value_status] ?? '—'}</td></tr>`).join('')}</tbody>
    </table></div>
  </details>`
}

function photographSection(quipu, text) {
  const matches = [...new Set(quipu.records.map(({ id }) => id))].filter((id) => Object.hasOwn(photographs, id))
  if (!matches.length) return `<p class="photo-unavailable">${text.noPhoto}</p>`
  return `<section class="photographs" aria-labelledby="photo-title">
    <h2 id="photo-title">${text.photographs}</h2>
    ${matches.map((id) => {
      const photo = photographs[id]
      const label = `${id} · ${photo.accession}`
      return `<figure>
        <img src="${photo.src}" width="${photo.width}" height="${photo.height}" alt="${escape(`${text.photoAlt} ${label}`)}" loading="lazy" decoding="async">
        <figcaption>
          <a href="${escape(photo.source)}">${escape(label)} · ${text.collectionRecord} ↗</a>
          <span>${escape(photo.credit)} · <a href="${escape(photo.licenseUrl)}">${escape(photo.license)}</a> · ${text.photoWeb}</span>
        </figcaption>
      </figure>`
    }).join('')}
  </section>`
}

function detail(quipu, lang) {
  const text = locales[lang]
  const id = quipu.quipu_id
  const name = `${text.quipu} ${id}`
  const stats = quipu.count ? number(quipu.count, text.cord.toLowerCase(), text.cords, lang) : text.noCords
  const description = [name, quipu.alias, quipu.museum, stats].filter(Boolean).join(' · ')
  const hasViewer = quipu.records.some(({ diagram }) => diagram)
  return layout({
    lang, hasViewer, path: detailPath(id), title: `${name}${quipu.alias ? ` (${quipu.alias})` : ''} | Open Quipu`, description,
    schema: { '@context': 'https://schema.org', '@type': 'WebPage', name, description, inLanguage: lang, url: origin + localized(lang, detailPath(id)), isPartOf: { '@type': 'WebSite', name: 'Open Quipu', url: origin } },
    body: `<article class="detail">
      <a class="back" href="${localized(lang, '/')}">← ${text.back}</a>
      <div class="detail-head"><div><p class="eyebrow">${text.quipu}</p><h1>${id}</h1><p class="counts">${stats}</p></div>
      <dl>${[[text.alias, quipu.alias], [text.museum, quipu.museum], [text.accession, quipu.accession], [text.provenance, quipu.provenance], ['OKR', quipu.records.map(({ id: recordId }) => recordId).join(' · ')]].filter(([, value]) => value).map(([label, value]) => `<div><dt>${label}</dt><dd>${escape(value)}</dd></div>`).join('')}</dl></div>
      ${photographSection(quipu, text)}
      <h2>${text.diagram}</h2>
      ${hasViewer ? `<p class="method">${text.method}</p>` : ''}
      ${quipu.records.map(({ diagram, data, cords, id: recordId, condition, primary }, i) => `<section class="record">
        <div class="record-head"><h3>${recordId}</h3>${diagram ? `<span>${number(cords.length, text.cord.toLowerCase(), text.cords, lang)}</span>` : ''}</div>
        ${diagram ? `${quipuViewer({ text, diagram, recordId, lazy: i > 0 })}
          <div class="record-meta"><noscript><p>${text.scroll}</p></noscript>
            ${diagram.estimated ? `<p>${text.estimated}</p>` : ''}${diagram.hasDetached ? `<p>${text.detached}</p>` : ''}
            ${primary.some(({ lengthCm }) => lengthCm > 0) ? `<p>${text.primary}: ${primary.filter(({ lengthCm }) => lengthCm > 0).map(({ lengthCm }) => `${count(lengthCm, lang)} cm`).join(' · ')}</p>` : ''}
            ${condition ? `<p>${text.condition}: ${escape(condition)}</p>` : ''}
            <div class="record-links"><a href="${diagram.path}">${text.measuredSvg} ↗</a><a href="${diagram.spaced}">${text.spacedSvg} ↗</a><a href="${data}" download>${text.recordJson} ↓</a></div>
          </div>${cords.length ? cordTable(cords, lang) : ''}`
          : `<p class="empty">${text.noCords}${recordId !== id && byId.has(recordId) ? ` · <a href="${localized(lang, detailPath(recordId))}">${text.registryRecord} ${recordId} ↗</a>` : ''}${data ? ` · <a href="${data}" download>${text.recordJson} ↓</a>` : ''}</p>`}
      </section>`).join('')}
      ${quipu.image_url ? `<a class="reference" href="${escape(quipu.image_url)}">${text.reference} ↗</a>` : ''}
    </article>`,
  })
}

const routes = []
async function pageFile(lang, path, html) {
  const route = localized(lang, path)
  await writeFile(join(output, route === '/' ? 'index.html' : `${route.slice(1)}.html`), html)
  routes.push(`<url><loc>${origin + route}</loc>${alternates(path).map(([code, href]) => `<xhtml:link rel="alternate" hreflang="${code}" href="${href}"/>`).join('')}</url>`)
}

for (const lang of languages) {
  const brandTitle = `${brandText[lang].title} | Open Quipu`
  await pageFile(lang, '/brand', layout({
    lang, path: '/brand', title: brandTitle, description: brandText[lang].description, body: brandPage(lang),
    schema: { '@context': 'https://schema.org', '@type': 'WebPage', name: brandTitle, inLanguage: lang, url: origin + localized(lang, '/brand') },
  }))
  for (let page = 1; page <= pageCount; page++) await pageFile(lang, catalogPath(page), gallery(lang, page))
  for (const quipu of quipus) await pageFile(lang, detailPath(quipu.quipu_id), detail(quipu, lang))
}
await writeFile(join(output, '404.html'), layout({
  lang: 'es', path: '/', title: `${locales.es.missing} | Open Quipu`, description: locales.es.missing, notFound: true,
  body: `<section class="subhead"><h1>${locales.es.missing}</h1><a href="/">← ${locales.es.back}</a></section>`,
}))
await writeFile(join(output, 'sitemap.xml'), `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">\n${routes.join('\n')}\n</urlset>`)
await writeFile(join(output, 'robots.txt'), `User-agent: *\nAllow: /\nSitemap: ${origin}/sitemap.xml\n`)
await writeFile(join(output, 'data-credits.txt'), `Open Quipu · Large edition\n${dataSource}\nOpen Khipu Repository 2.1.0: ${upstream}\nLicenses: ${origin + license}\n${origin + okrLicense}\n`)
console.log(`Generated ${routes.length} pages from ${quipus.length} entries and ${cordCount} cords.`)
