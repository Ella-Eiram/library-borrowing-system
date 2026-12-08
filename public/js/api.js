// Small helpers shared by every page: calling our own REST API and safe HTML output.

/** Calls our API. Resolves with JSON, or rejects with an Error whose message is the API's { error }. */
export async function api(method, path, body) {
  let res;
  try {
    res = await fetch(`/api${path}`, {
      method,
      headers: body === undefined ? {} : { 'Content-Type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
      credentials: 'same-origin',
    });
  } catch {
    throw new Error('Cannot reach the server. Check your connection and try again.');
  }
  if (res.status === 204) return null;
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err = new Error(data.error || `Request failed (${res.status})`);
    err.status = res.status;
    err.fields = data.fields;
    throw err;
  }
  return data;
}

const ESC = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
/** Escapes text before it goes into innerHTML, so data can never become HTML or script. */
export const h = (value) => String(value ?? '').replace(/[&<>"']/g, (c) => ESC[c]);

export const peso = (n) => `₱${Number(n || 0).toLocaleString('en-PH', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
export const date = (iso) => (iso ? new Date(iso).toLocaleDateString('en-PH', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'Asia/Manila' }) : '—');
export const dateTime = (iso) => (iso ? new Date(iso).toLocaleString('en-PH', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit', timeZone: 'Asia/Manila' }) : '—');

let toastTimer;
export function toast(message, type = 'info') {
  document.querySelector('.toast')?.remove();
  const el = document.createElement('div');
  el.className = `toast ${type === 'error' ? 'error' : ''}`;
  el.setAttribute('role', type === 'error' ? 'alert' : 'status');
  el.textContent = message;
  document.body.append(el);
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.remove(), 4000);
}

/** Shows field messages from a 400 response next to the inputs of a form. */
export function showFieldErrors(form, err) {
  form.querySelectorAll('.field-error').forEach((e) => e.remove());
  form.querySelectorAll('[aria-invalid]').forEach((e) => e.removeAttribute('aria-invalid'));
  const fields = err?.fields || {};
  let first = null;
  for (const [name, message] of Object.entries(fields)) {
    const input = form.elements[name];
    if (!input || !input.parentElement) continue;
    input.setAttribute('aria-invalid', 'true');
    const p = document.createElement('p');
    p.className = 'field-error';
    p.id = `${form.id || 'f'}-${name}-error`;
    p.textContent = message;
    input.setAttribute('aria-describedby', p.id);
    input.parentElement.append(p);
    first ??= input;
  }
  first?.focus();
  return Boolean(first);
}

/** Disables a button and shows a spinner while `work` runs. */
export async function busy(button, work) {
  button.disabled = true;
  button.setAttribute('aria-busy', 'true');
  try {
    return await work();
  } finally {
    button.disabled = false;
    button.removeAttribute('aria-busy');
  }
}

export function coverImg(url, title, cls = 'cover') {
  if (!url) return `<div class="${cls} placeholder" aria-hidden="true">${h(title?.[0] ?? '?')}</div>`;
  return `<img class="${cls}" src="${h(url)}?default=false" alt="" loading="lazy" data-fallback="${h(title?.[0] ?? '?')}">`;
}

// Cover images that do not exist on Open Library are swapped for a letter placeholder.
document.addEventListener('error', (e) => {
  const img = e.target;
  if (img.tagName === 'IMG' && img.dataset.fallback) {
    const div = document.createElement('div');
    div.className = `${img.className} placeholder`;
    div.setAttribute('aria-hidden', 'true');
    div.textContent = img.dataset.fallback;
    img.replaceWith(div);
  }
}, true);
