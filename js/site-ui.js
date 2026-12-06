// Small UI entry point, independent of banking/session requests.
import { initUiStyleSwitch } from './ui-style-switch.js';

const header = document.querySelector('header');
if (!['admin', 'admin-login'].includes(document.body.dataset.page)) {
  initUiStyleSwitch();
}

// Responsive navigation
const menuToggle = document.querySelector('.menu-toggle');
const primaryNavigation = document.querySelector('#primary-navigation');
if (menuToggle && primaryNavigation) {
  const fallbackFocused = document.activeElement?.classList.contains('fallback-menu-link');
  const initiallyOpen = window.location.hash === `#${primaryNavigation.id}`;
  function setMenuOpen(open) {
    menuToggle.setAttribute('aria-expanded', String(open));
    menuToggle.setAttribute('aria-label', open ? 'Close navigation menu' : 'Open navigation menu');
    primaryNavigation.classList.toggle('is-open', open);
  }
  menuToggle.addEventListener('click', () => {
    setMenuOpen(menuToggle.getAttribute('aria-expanded') !== 'true');
  });
  primaryNavigation.addEventListener('click', (event) => {
    if (event.target.closest('a')) setMenuOpen(false);
  });
  setMenuOpen(initiallyOpen);
  menuToggle.hidden = false;
  header.classList.add('menu-ready');
  if (fallbackFocused) menuToggle.focus();
  const mobileLayout = window.matchMedia('(max-width: 820px)');
  mobileLayout.addEventListener('change', () => setMenuOpen(false));
  window.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && primaryNavigation.classList.contains('is-open')) {
      setMenuOpen(false);
      menuToggle.focus();
    }
  });
}

document.querySelectorAll('#primary-navigation a').forEach((link) => {
  const target = new URL(link.href, window.location.href);
  if (!target.hash && target.pathname === window.location.pathname) {
    link.setAttribute('aria-current', 'page');
  }
});

