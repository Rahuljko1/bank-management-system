const preferenceKey = 'smart-bank-ui-style';

export function initUiStyleSwitch() {
  const actions = document.querySelectorAll('header.bank-header .log, .auth-actions');
  if (!actions.length) return;

  const buttons = Array.from(actions, (group) => {
    const existing = group.querySelector('.ui-style-switch');
    if (existing) return existing;
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'ui-style-switch';
    button.setAttribute('aria-label', 'Gen Z interface');
    button.innerHTML = `
      <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor"
           stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">
        <path class="theme-moon" d="M20.7 13.1A8.7 8.7 0 0 1 10.9 3.3a8.8 8.8 0 1 0 9.8 9.8Z"/>
        <g class="theme-sun"><circle cx="12" cy="12" r="4"/><path d="M12 1.5v2m0 17v2M1.5 12h2m17 0h2M4.6 4.6 6 6m12 12 1.4 1.4m0-14.8L18 6M6 18l-1.4 1.4"/></g>
      </svg>`;
    group.append(button);
    return button;
  });

  function applyStyle(enabled) {
    document.documentElement.classList.toggle('genz-ui', enabled);
    for (const button of buttons) {
      button.setAttribute('aria-pressed', String(enabled));
      button.title = enabled ? 'Switch to classic UI' : 'Switch to Gen Z UI';
    }
  }

  applyStyle(document.documentElement.classList.contains('genz-ui'));

  function toggleStyle() {
    const enabled = !document.documentElement.classList.contains('genz-ui');
    applyStyle(enabled);
    try { localStorage.setItem(preferenceKey, enabled ? 'genz' : 'classic'); } catch { /* Keep the current-page choice. */ }
  }
  for (const button of buttons) button.addEventListener('click', toggleStyle);

  window.addEventListener('storage', (event) => {
    if (event.key === preferenceKey || event.key === null) applyStyle(event.newValue === 'genz');
  });
}
