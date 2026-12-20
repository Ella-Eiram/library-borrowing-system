import { api, busy, showFieldErrors } from './api.js';
import { setupPwa } from './pwa.js';

setupPwa(document.querySelector('#install'));

const loginForm = document.querySelector('#login-form');
const registerForm = document.querySelector('#register-form');
const tabs = { login: document.querySelector('#tab-login'), register: document.querySelector('#tab-register') };

function showTab(name) {
  const isLogin = name === 'login';
  tabs.login.setAttribute('aria-selected', String(isLogin));
  tabs.register.setAttribute('aria-selected', String(!isLogin));
  loginForm.hidden = !isLogin;
  registerForm.hidden = isLogin;
  (isLogin ? loginForm : registerForm).querySelector('input').focus();
}
tabs.login.addEventListener('click', () => showTab('login'));
tabs.register.addEventListener('click', () => showTab('register'));

// Already logged in? Go straight to the app.
api('GET', '/auth/me').then(() => location.replace('/app')).catch(() => {});

function setMessage(form, text) {
  const p = form.querySelector('.form-message');
  p.textContent = text || '';
  p.hidden = !text;
}

async function submit(form, path) {
  const body = Object.fromEntries(new FormData(form));
  setMessage(form, '');
  try {
    await busy(form.querySelector('button[type=submit]'), () => api('POST', path, body));
    location.assign('/app');
  } catch (err) {
    if (!showFieldErrors(form, err)) setMessage(form, err.message);
  }
}

loginForm.addEventListener('submit', (e) => {
  e.preventDefault();
  submit(loginForm, '/auth/login');
});
registerForm.addEventListener('submit', (e) => {
  e.preventDefault();
  submit(registerForm, '/auth/register');
});
