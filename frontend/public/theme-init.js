(() => {
  const key = 'wearledger-theme'
  let theme = 'system'

  try {
    const stored = window.localStorage.getItem(key)
    if (stored === 'light' || stored === 'dark' || stored === 'system') {
      theme = stored
    }
  } catch {
    // Fallback to system preference when storage is unavailable.
  }

  const dark = theme === 'dark' || (
    theme === 'system' && window.matchMedia('(prefers-color-scheme: dark)').matches
  )
  const root = document.documentElement
  root.classList.toggle('dark', dark)
  document.addEventListener('DOMContentLoaded', () => {
    const canvas = getComputedStyle(root).getPropertyValue('--canvas').trim()
    if (canvas) document.querySelector('meta[name="theme-color"]')?.setAttribute('content', canvas)
  })
})()
