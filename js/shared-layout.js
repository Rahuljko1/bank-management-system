// Shared site chrome and session actions for the static learning pages.
import { api } from './api.js';
import { showAdminNav } from './features.js';
import { initUiStyleSwitch } from './ui-style-switch.js';

const protectedPage = ['dashboard', 'accounts', 'transactions', 'transfer', 'profile', 'beneficiaries', 'bills', 'support', 'admin'].includes(document.body.dataset.page);
const main = document.querySelector('main');
if (main && !main.id) main.id = 'main-content';

const header = document.querySelector('header');
if (!['admin', 'admin-login'].includes(document.body.dataset.page)) {
  initUiStyleSwitch();
}

// Responsive navigation
const menuToggle = document.querySelector('.menu-toggle');
const primaryNavigation = document.querySelector('#primary-navigation');
if (menuToggle && primaryNavigation) {
  menuToggle.hidden = false;
  header.classList.add('menu-ready');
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

document.querySelectorAll('[data-logout]').forEach((button) => {
  button.addEventListener('click', async () => {
    button.disabled = true;
    try { await api('/logout', { method: 'POST' }); }
    catch (error) { console.error(error.message); }
    window.location.replace('login.html');
  });
});

// Session navigation
const loginLink = document.querySelector('.log a[href="login.html"]');
const logoutButton = document.querySelector('[data-logout]');
if (loginLink && logoutButton) {
  loginLink.hidden = protectedPage;
  logoutButton.hidden = !protectedPage;

  if (!protectedPage) {
    api('/me').then(({ user }) => {
      loginLink.textContent = 'Dashboard';
      loginLink.href = 'dashboard.html';
      loginLink.hidden = false;
      logoutButton.hidden = false;
      const bankingLogin = document.querySelector('[data-banking-login]');
      if (bankingLogin) {
        bankingLogin.textContent = 'Go to your dashboard';
        bankingLogin.href = 'dashboard.html';
      }
      if (user.role === 'admin') showAdminNav();
    }).catch(() => {
      loginLink.textContent = 'Login';
      loginLink.href = 'login.html';
      loginLink.hidden = false;
      logoutButton.hidden = true;
    });
  }
}
