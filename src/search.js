const form = document.querySelector('.search')
const search = form.elements.q
const catalog = document.querySelector('#catalog')
const results = document.querySelector('#search-results')
const status = document.querySelector('#search-status')
const copy = form.dataset
const numbers = new Intl.NumberFormat(document.documentElement.lang)
let searchIndex
let request = 0

function normalize(text) {
  return text.normalize('NFD').replace(/\p{Mark}/gu, '').toLowerCase().trim()
}

function loadIndex() {
  searchIndex ??= fetch(copy.index).then(async (response) => {
    if (!response.ok) throw new Error('Could not load the search index')
    return (await response.json()).map((row) => ({
      row, text: normalize(row.slice(0, 5).join(' ')),
    }))
  }).catch((error) => {
    searchIndex = undefined
    throw error
  })
  return searchIndex
}

function element(tag, text, className) {
  const node = document.createElement(tag)
  if (text) node.textContent = text
  if (className) node.className = className
  return node
}

function makeCard([id, alias, , , , amount, thumb]) {
  const item = element('li')
  const link = element('a', '', 'card')
  link.href = `${copy.prefix}/quipus/${id}`
  const image = element('img')
  image.alt = ''
  image.width = 320
  image.height = 142
  image.loading = 'lazy'
  image.decoding = 'async'
  image.src = thumb
  const label = element('div', '', 'card-label')
  const count = amount ? `${numbers.format(amount)} ${amount === 1 ? copy.cord : copy.cords}` : copy.noCords
  label.append(element('strong', id), element('span', count))
  link.append(image, label)
  if (alias) link.append(element('div', alias, 'card-alias'))
  item.append(link)
  return item
}

async function render() {
  const current = ++request
  const query = normalize(search.value)
  if (!query) {
    catalog.hidden = false
    results.hidden = true
    status.hidden = true
    results.replaceChildren()
    return
  }
  status.hidden = false
  status.textContent = copy.searching
  try {
    const index = await loadIndex()
    if (current !== request) return
    const terms = query.split(/\s+/)
    const matches = index.filter(({ text }) => terms.every((term) => text.includes(term)))
    results.replaceChildren(...matches.map(({ row }) => makeCard(row)))
    results.hidden = !matches.length
    catalog.hidden = true
    status.textContent = matches.length ? `${numbers.format(matches.length)} ${copy.results}` : copy.empty
  } catch {
    if (current === request) status.textContent = copy.error
  }
}

form.hidden = false
form.addEventListener('submit', (event) => {
  event.preventDefault()
  render()
})
search.addEventListener('input', render)
window.addEventListener('pageshow', () => {
  if (search.value) render()
})
