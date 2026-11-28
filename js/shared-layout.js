// Shared site chrome and session actions for the static learning pages.
import { api } from './api.js';
import { showAdminNav } from './features.js';
const protectedPage = ['dashboard', 'accounts', 'transactions', 'transfer', 'profile', 'beneficiaries', 'bills', 'support', 'admin'].includes(document.body.dataset.page);
const homeHref = protectedPage ? 'dashboard.html' : 'homepage.html';
const homeLabel = protectedPage ? 'Smart Bank dashboard' : 'Smart Bank home';
const navigationLinks = protectedPage
  ? `<li><a href="dashboard.html">Overview</a></li><li><a href="accounts.html">Accounts &amp; balance</a></li>
      <li><a href="transactions.html">Transactions</a></li><li><a href="transfer.html">Transfer</a></li>
      <li><a href="bills.html">Bills</a></li><li><a href="beneficiaries.html">Beneficiaries</a></li>
      <li><a href="support.html">Support</a></li><li><a href="profile.html">Profile</a></li>`
  : `<li><a href="homepage.html">Home</a></li><li><a href="about.html">About us</a></li>
      <li><a href="homepage.html#quick-access">Personal banking</a></li><li><a href="homepage.html#services">Services</a></li>
      <li><a href="contact.html">Contact us</a></li>`;
const main = document.querySelector('main');
if (main) {
  if (!main.id) main.id = 'main-content';
  const skipLink = document.createElement('a');
  skipLink.className = 'skip-link';
  skipLink.href = '#main-content';
  skipLink.textContent = 'Skip to main content';
  const firstContent = document.querySelector('header') || main;
  const existingBanner = document.querySelector('.fictional-banner');
  if (existingBanner) existingBanner.before(skipLink);
  else {
    const fictionalBanner = document.createElement('div');
    fictionalBanner.className = 'fictional-banner';
    fictionalBanner.textContent = 'Smart Bank demo · All accounts and transactions are fictional.';
    firstContent.before(skipLink, fictionalBanner);
  }
}

const header = document.querySelector('header');
if (header && !header.classList.contains('bank-header')) {
  header.className = 'bank-header';
  header.innerHTML = `
    <a class="logo" href="${homeHref}" aria-label="${homeLabel}">
      <img src="../images/favicon.svg" alt="" width="40" height="40">
      <span class="brand-name">Smart Bank</span>
    </a>
    <button class="menu-toggle" type="button" aria-expanded="false" aria-controls="primary-navigation" aria-label="Open navigation menu"><span></span><span></span><span></span></button>
    <nav class="menu" id="primary-navigation" aria-label="${protectedPage ? 'Banking navigation' : 'Main navigation'}"><ul class="menu-bar">${navigationLinks}</ul></nav>
    <div class="log"><a class="account-login" href="login.html">Login</a><button type="button" data-logout hidden>Logout</button></div>`;
}

const menuToggle = document.querySelector('.menu-toggle');
const primaryNavigation = document.querySelector('#primary-navigation');
if (menuToggle && primaryNavigation) {
  menuToggle.hidden = false;
  header.classList.add('menu-ready');
  menuToggle.addEventListener('click', () => {
    const isOpen = menuToggle.getAttribute('aria-expanded') === 'true';
    menuToggle.setAttribute('aria-expanded', String(!isOpen));
    menuToggle.setAttribute('aria-label', isOpen ? 'Open navigation menu' : 'Close navigation menu');
    primaryNavigation.classList.toggle('is-open', !isOpen);
  });
  primaryNavigation.addEventListener('click', (event) => {
    if (event.target.closest('a')) {
      menuToggle.setAttribute('aria-expanded', 'false');
      menuToggle.setAttribute('aria-label', 'Open navigation menu');
      primaryNavigation.classList.remove('is-open');
    }
  });
  window.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && primaryNavigation.classList.contains('is-open')) {
      menuToggle.setAttribute('aria-expanded', 'false');
      menuToggle.setAttribute('aria-label', 'Open navigation menu');
      primaryNavigation.classList.remove('is-open');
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

const footer = document.querySelector('footer');
if (footer && !footer.querySelector('.footer-links')) {
  footer.className = 'footer';
  footer.innerHTML = `
    <nav class="footer-links" aria-label="Footer navigation">
        <a href="about.html">About us</a>
        <a href="security.html">Security</a>
        <a href="updates.html">Service updates</a>
        <a href="faq.html">FAQs</a>
        <a href="help.html">Help centre</a>
        <a href="contact.html">Contact us</a>
    </nav>
    <details class="footer-more">
        <summary>More links</summary>
        <nav class="footer-links" aria-label="More footer links">
            <a href="login.html">Login</a>
            <a href="signup.html">Open a demo account</a>
            <a href="accounts.html">Accounts</a>
            <a href="loans.html">Loans</a>
            <a href="cards.html">Cards</a>
            <a href="investments.html">Investments</a>
            <a href="careers.html">Careers</a>
        </nav>
    </details>
    <a class="footer-brand" href="homepage.html" aria-label="Smart Bank home">
        <img src="../images/favicon.svg" width="26" height="26" alt="">
        <span>© 2026 Smart Bank</span>
    </a>`;
}

document.querySelectorAll('[data-logout]').forEach((button) => {
  button.addEventListener('click', async () => {
    button.disabled = true;
    try { await api('/logout', { method: 'POST' }); }
    catch (error) { console.error(error.message); }
    window.location.replace('login.html');
  });
});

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
