const theme = document.querySelector('#theme')
theme.value = document.documentElement.dataset.theme || 'system'
theme.disabled = false
theme.addEventListener('change', () => {
  document.documentElement.dataset.theme = theme.value
  try { localStorage.setItem('openquipu-theme', theme.value) } catch {}
})

const language = document.querySelector('.language-menu')
language.addEventListener('toggle', () => {
  if (!language.open) return
  const query = new URLSearchParams(location.search).get('q')
  for (const link of language.querySelectorAll('a')) {
    const url = new URL(link.href)
    if (query) url.searchParams.set('q', query)
    else url.searchParams.delete('q')
    link.href = url
  }
})
document.addEventListener('click', (event) => {
  if (!language.contains(event.target)) language.open = false
})
language.addEventListener('keydown', (event) => {
  if (event.key === 'Escape' && language.open) {
    language.open = false
    language.querySelector('summary').focus()
    event.preventDefault()
  }
})
