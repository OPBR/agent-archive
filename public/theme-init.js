// Applies the saved theme before first paint so the desktop app never flashes
// white when the user prefers dark mode. Loaded as a blocking script from
// index.html; kept in public/ so it is served as-is (same-origin, CSP-safe).
try {
  const saved = localStorage.getItem('aa.theme')
  const prefersDark = window.matchMedia?.('(prefers-color-scheme: dark)').matches
  document.documentElement.dataset.theme =
    saved === 'light' || saved === 'dark' ? saved : prefersDark ? 'dark' : 'light'
} catch {
  // localStorage can be unavailable (private mode); the app falls back to CSS.
}
