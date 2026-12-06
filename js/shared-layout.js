// Shared site chrome and session actions for the static learning pages.
import { api } from './api.js';
import './site-ui.js';

const protectedPage = ['dashboard', 'accounts', 'transactions', 'transfer', 'profile', 'beneficiaries', 'bills', 'support', 'admin'].includes(document.body.dataset.page);
const main = document.querySelector('main');
if (main && !main.id) main.id = 'main-content';

document.querySelectorAll('[data-logout]').forEach((button) => {
  const status = document.createElement('p');
  status.className = 'logout-status';
  status.setAttribute('role', 'alert');
  status.hidden = true;
  (button.closest('header') || button).insertAdjacentElement('afterend', status);
  button.addEventListener('click', async () => {
    if (button.disabled) return;
    button.disabled = true;
    status.hidden = true;
    try {
      await api('/logout', { method: 'POST' });
      window.location.replace('login.html');
    } catch {
      status.textContent = 'Logout could not be confirmed. Please try again.';
      status.hidden = false;
      button.disabled = false;
    }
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
      if (user.role === 'admin') {
        import('./features.js').then(({ showAdminNav }) => showAdminNav()).catch(console.error);
      }
    }).catch(() => {
      loginLink.textContent = 'Login';
      loginLink.href = 'login.html';
      loginLink.hidden = false;
      logoutButton.hidden = true;
    });
  }
}
