// Resolve the initial auth view before the body can paint.
document.documentElement.dataset.authMode = location.hash === '#signup' ? 'signup' : 'login';

try {
  if (localStorage.getItem('smart-bank-ui-style') === 'genz') {
    document.documentElement.classList.add('genz-ui');
  }
} catch {
  // Use the default theme when browser storage is unavailable.
}
