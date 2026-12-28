const TOKEN_KEY = 'frota_access_token';
const state = {
  user: null,
  vehicles: [],
  drivers: [],
  maintenanceTypes: [],
  rows: { vehicles: [], fuel: [], maintenance: [] },
  report: null,
  charts: { vehicle: null, trend: null }
};
const money = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' });
const quantity = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 1 });
const dateFormat = new Intl.DateTimeFormat('pt-BR', { timeZone: 'UTC' });

function esc(value) {
  return String(value == null ? '' : value).replace(/[&<>"']/g, (char) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
  }[char]));
}

async function api(url, options = {}) {
  const token = localStorage.getItem(TOKEN_KEY) || null;

  const headers = { ...(options.body ? { 'Content-Type': 'application/json' } : {}), ...options.headers };
  
  if (token) headers.Authorization = `Bearer ${token}`;

  const response = await fetch(url, { ...options, headers });
  const body = await response.json().catch(() => ({}));
  
  if (!response.ok) {
    if (response.status === 401 && token) {
      localStorage.removeItem(TOKEN_KEY);
      if (window.location.pathname !== '/login.html') window.location.assign('/login.html');
    }
    throw new Error(body.error || 'Não foi possível concluir a solicitação.');
  }
  return body;
}

function signOut() {
  localStorage.removeItem(TOKEN_KEY);
  window.location.assign('/login.html');
}

function toast(message, isError = false) {
  const node = document.createElement('div');
  node.className = 'toast align-items-center show';
  node.setAttribute('role', 'status');
  node.innerHTML = `<div class="d-flex"><div class="toast-body">${esc(message)}</div><button type="button" class="btn-close me-3 m-auto" aria-label="Fechar"></button></div>`;
  if (isError) node.style.borderLeft = '3px solid #DC5B62';
  node.querySelector('button').addEventListener('click', () => node.remove());
  document.getElementById('toast-container').append(node);
  window.setTimeout(() => node.remove(), 4500);
}

function formatDate(value) {
  if (!value) return '—';
  const parts = value.slice(0, 10).split('-');
  return dateFormat.format(new Date(Date.UTC(Number(parts[0]), Number(parts[1]) - 1, Number(parts[2]))));
}

function selected(value, target) {
  return String(value) === String(target) ? ' selected' : '';
}

function currentMonth() {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
}

function monthLabel(month, options = { month: 'short', year: '2-digit' }) {
  const [year, value] = month.split('-').map(Number);
  return new Intl.DateTimeFormat('pt-BR', options).format(new Date(year, value - 1, 1));
}

function monthQuery(month, months = 6) {
  return new URLSearchParams({ mes: month, meses: String(months) });
}

function percentChange(current, previous) {
  if (!previous) return current ? null : 0;
  return ((current - previous) / previous) * 100;
}

async function requireAuth() {
  if (!localStorage.getItem(TOKEN_KEY)) {
    window.location.replace('/login.html');
    throw new Error('Sessão ausente.');
  }
  const user = await api('/api/auth/me');
  state.user = user;
  document.querySelectorAll('.user-email').forEach((email) => {
    email.textContent = user.email || '';
  });
  const date = document.getElementById('today-label');
  if (date) date.textContent = new Intl.DateTimeFormat('pt-BR', { dateStyle: 'full' }).format(new Date());
  return user;
}

document.addEventListener('click', (event) => {
  if (event.target.closest('[data-logout]')) {
    event.preventDefault();
    signOut();
  }
});

window.Frota = {
  state,
  tokenKey: TOKEN_KEY,
  money,
  quantity,
  esc,
  api,
  signOut,
  toast,
  formatDate,
  selected,
  currentMonth,
  monthLabel,
  monthQuery,
  percentChange,
  requireAuth
};
