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
let pendingPageRequests = 0;
let pageLoadingTimer = null;

let loadingScreen = document.querySelector('.page-loading-screen');
if (!loadingScreen) {
  loadingScreen = document.createElement('div');
  loadingScreen.className = 'page-loading-screen';
  loadingScreen.setAttribute('role', 'status');
  loadingScreen.setAttribute('aria-live', 'polite');
  loadingScreen.innerHTML = '<span class="page-spinner" aria-hidden="true"></span><span>Carregando informações…</span>';
  document.body.prepend(loadingScreen);
}
document.body.classList.add('page-is-loading');
document.body.hidden = false;
schedulePageLoadingEnd();

function beginPageLoading() {
  pendingPageRequests += 1;
  if (pageLoadingTimer) window.clearTimeout(pageLoadingTimer);
  document.body.classList.add('page-is-loading');
}

function endPageLoading() {
  pendingPageRequests = Math.max(0, pendingPageRequests - 1);
  if (pendingPageRequests > 0) return;
  schedulePageLoadingEnd();
}

function schedulePageLoadingEnd() {
  if (pageLoadingTimer) window.clearTimeout(pageLoadingTimer);
  pageLoadingTimer = window.setTimeout(() => {
    if (pendingPageRequests === 0) document.body.classList.remove('page-is-loading');
  }, 250);
}

function esc(value) {
  return String(value == null ? '' : value).replace(/[&<>"']/g, (char) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
  }[char]));
}

async function api(url, options = {}) {
  const token = localStorage.getItem(TOKEN_KEY) || null;

  const headers = { ...(options.body ? { 'Content-Type': 'application/json' } : {}), ...options.headers };

  if (token) headers.Authorization = `Bearer ${token}`;

  const tracksPageLoading = !options.method || options.method.toUpperCase() === 'GET';
  if (tracksPageLoading) beginPageLoading();
  try {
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
  } finally {
    if (tracksPageLoading) endPageLoading();
  }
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

const deleteResources = {
  vehicle: {
    path: '/api/veiculos',
    rows: () => state.rows.vehicles,
    description: (row) => `veículo ${row.placa}`
  },
  fuel: {
    path: '/api/abastecimentos',
    rows: () => state.rows.fuel,
    description: (row) => `abastecimento de ${formatDate(row.data)}`
  },
  maintenance: {
    path: '/api/manutencoes',
    rows: () => state.rows.maintenance,
    description: (row) => `manutenção de ${formatDate(row.data)}`
  },
  driver: {
    path: '/api/motoristas',
    rows: () => state.drivers,
    description: (row) => `motorista ${row.nome}`
  }
};

const deleteModalElement = document.createElement('div');
deleteModalElement.className = 'modal fade';
deleteModalElement.id = 'delete-confirm-modal';
deleteModalElement.tabIndex = -1;
deleteModalElement.setAttribute('aria-labelledby', 'delete-confirm-title');
deleteModalElement.setAttribute('aria-hidden', 'true');
deleteModalElement.innerHTML = `
  <div class="modal-dialog modal-dialog-centered">
    <div class="modal-content">
      <div class="modal-header">
        <h2 class="modal-title h5" id="delete-confirm-title">Confirmar exclusão</h2>
        <button type="button" class="btn-close" data-bs-dismiss="modal" aria-label="Fechar"></button>
      </div>
      <div class="modal-body"><p class="mb-0" id="delete-confirm-text"></p></div>
      <div class="modal-footer">
        <button type="button" class="btn btn-light" data-bs-dismiss="modal">Cancelar</button>
        <button type="button" class="btn btn-delete-confirm" id="delete-confirm-button">Excluir</button>
      </div>
    </div>
  </div>`;
document.body.append(deleteModalElement);
let deleteModal = null;
const deleteConfirmText = deleteModalElement.querySelector('#delete-confirm-text');
const deleteConfirmButton = deleteModalElement.querySelector('#delete-confirm-button');
let pendingDelete = null;

document.addEventListener('click', async (event) => {
  const button = event.target.closest('[data-delete]');
  if (!button) return;

  const resource = deleteResources[button.dataset.delete];
  if (!resource) return;

  const row = resource.rows().find((item) => item.id === button.dataset.id);
  if (!row) {
    toast('Registro não encontrado. Atualize a página e tente novamente.', true);
    return;
  }

  pendingDelete = { button, row, resource };
  deleteConfirmText.textContent = `Deseja excluir ${resource.description(row)}?`;
  if (!deleteModal) {
    deleteModal = new bootstrap.Modal(deleteModalElement, { backdrop: 'static', keyboard: false });
  }
  deleteModal.show();
});

deleteConfirmButton.addEventListener('click', async () => {
  if (!pendingDelete) return;
  const { button, row, resource } = pendingDelete;
  button.disabled = true;
  deleteConfirmButton.disabled = true;
  try {
    await api(`${resource.path}/${encodeURIComponent(row.id)}`, { method: 'DELETE' });
    pendingDelete = null;
    deleteModal.hide();
    window.location.reload();
  } catch (error) {
    toast(error.message, true);
  } finally {
    button.disabled = false;
    deleteConfirmButton.disabled = false;
  }
});

deleteModalElement.addEventListener('hidden.bs.modal', () => {
  pendingDelete = null;
});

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

async function requireAuth(...tipos) {
  if (!tipos.length) tipos = [100]; // sem informar, só admin

  if (!localStorage.getItem(TOKEN_KEY)) {
    window.location.replace('/login.html');
    throw new Error('Sessão ausente.');
  }
  const user = await api('/api/auth/me');
  if (!tipos.includes(user.tipo)) {
    window.location.replace(user.tipo === 100 ? '/admin/dashboard.html' : '/motorista/painel.html');
    throw new Error('Acesso negado.');
  }

  document.body.hidden = false;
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
