try {
  if (localStorage.getItem('smart-bank-ui-style') === 'genz') {
    document.documentElement.classList.add('genz-ui');
  }
} catch {
  // Use the default theme when browser storage is unavailable.
}
