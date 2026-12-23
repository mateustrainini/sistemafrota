const TOKEN_KEY = 'frota_access_token';
const state = {
  user: null,
  vehicles: [],
  maintenanceTypes: [],
  rows: { vehicles: [], fuel: [], maintenance: [] },
  report: null,
  charts: { vehicle: null, trend: null },
  activeScreen: 'dashboard'
};
const loginScreen = document.getElementById('login-screen');
const appScreen = document.getElementById('app-screen');
const modal = new bootstrap.Modal(document.getElementById('record-modal'));
const recordForm = document.getElementById('record-form');
const money = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' });
const quantity = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 1 });
const dateFormat = new Intl.DateTimeFormat('pt-BR', { timeZone: 'UTC' });

function esc(value) {
  return String(value == null ? '' : value).replace(/[&<>"']/g, (char) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
  }[char]));
}

function showLoginError(message) {
  const alert = document.getElementById('login-error');
  alert.textContent = message;
  alert.classList.remove('d-none');
}

async function api(url, options = {}) {
  const token = localStorage.getItem(TOKEN_KEY);
  const headers = { ...(options.body ? { 'Content-Type': 'application/json' } : {}), ...options.headers };
  if (token) headers.Authorization = `Bearer ${token}`;
  const response = await fetch(url, { ...options, headers });
  const body = await response.json().catch(() => ({}));
  if (!response.ok) {
    if (response.status === 401 && token) signOut();
    throw new Error(body.error || 'Nao foi possivel concluir a solicitacao.');
  }
  return body;
}

function signOut() {
  localStorage.removeItem(TOKEN_KEY);
  state.user = null;
  appScreen.classList.add('d-none');
  loginScreen.classList.remove('d-none');
}

function toast(message, isError = false) {
  const node = document.createElement('div');
  node.className = 'toast align-items-center show';
  node.setAttribute('role', 'status');
  node.innerHTML = `<div class="d-flex"><div class="toast-body">${esc(message)}</div><button type="button" class="btn-close me-3 m-auto" aria-label="Fechar"></button></div>`;
  if (isError) node.style.borderLeft = '3px solid #d6534a';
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

function setScreen(screen) {
  state.activeScreen = screen;
  document.querySelectorAll('.view-panel').forEach((panel) => panel.classList.add('d-none'));
  const target = document.getElementById(`view-${screen}`);
  if (target) target.classList.remove('d-none');
  document.querySelectorAll('.sidebar .nav-link').forEach((link) => link.classList.toggle('active', link.dataset.screen === screen));
  const names = { dashboard: 'Visao geral', vehicles: 'Veiculos', fuel: 'Abastecimentos', maintenance: 'Manutencoes', reports: 'Relatorios' };
  document.getElementById('breadcrumb').innerHTML = `Frota <span class="mx-2">/</span> ${esc(names[screen] || names.dashboard)}`;
  const offcanvas = document.getElementById('mobile-nav');
  const instance = bootstrap.Offcanvas.getInstance(offcanvas);
  if (instance) instance.hide();
  if (screen === 'vehicles') loadVehicles();
  if (screen === 'fuel') loadFuel();
  if (screen === 'maintenance') loadMaintenance();
  if (screen === 'dashboard') loadDashboard();
  if (screen === 'reports') loadReport();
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

function variationMarkup(current, previous, metricKey) {
  if (current == null || previous == null) return '<span>Sem base de comparacao</span>';
  const change = percentChange(Number(current || 0), Number(previous || 0));
  if (change == null) return '<span>Novo neste mes</span>';
  if (change === 0) return '<span>Sem variacao vs. mes anterior</span>';
  const costMetric = ['fuel_cost', 'maintenance_cost', 'cost_per_km'].includes(metricKey);
  const className = (costMetric ? change < 0 : change > 0) ? 'positive' : 'negative';
  return `<span class="${className}">${change > 0 ? '+' : ''}${quantity.format(change)}%</span> vs. mes anterior`;
}

async function loadDashboard() {
  const monthInput = document.getElementById('dashboard-month');
  if (!monthInput.value) monthInput.value = currentMonth();
  const month = monthInput.value;
  const months = Number(document.getElementById('trend-months').value || 6);
  const error = document.getElementById('dashboard-error');
  error.classList.add('d-none');
  try {
    state.report = await api(`/api/relatorios/mensal?${monthQuery(month, months)}`);
    renderDashboard();
  } catch (requestError) {
    error.textContent = requestError.message;
    error.classList.remove('d-none');
  }
}

function renderDashboard() {
  const report = state.report;
  if (!report) return;
  const metrics = [
    { label: 'Km rodados', value: report.current.km_rodado == null ? '—' : `${quantity.format(report.current.km_rodado)} km`, symbol: '↗', key: 'km_rodado' },
    { label: 'Litros abastecidos', value: `${quantity.format(report.current.litros)} L`, symbol: '◉', key: 'litros' },
    { label: 'Gasto com combustivel', value: money.format(report.current.fuel_cost), symbol: 'R$', key: 'fuel_cost' },
    { label: 'Gasto com manutencao', value: money.format(report.current.maintenance_cost), symbol: '⚙', key: 'maintenance_cost' },
    { label: 'Custo por km', value: report.current.cost_per_km == null ? 'Sem dados' : `${money.format(report.current.cost_per_km)}/km`, symbol: '⌁', key: 'cost_per_km' }
  ];
  document.getElementById('dashboard-metrics').innerHTML = metrics.map((metric) => `
    <div class="col-6 col-md-4 col-xxl"><div class="metric-card"><div class="metric-top"><span>${metric.label}</span><span class="metric-symbol">${metric.symbol}</span></div><div class="metric-value">${metric.value}</div><div class="metric-change">${variationMarkup(report.current[metric.key], report.previous[metric.key], metric.key)}</div></div></div>`).join('');
  renderCharts(report);
  renderRanking();
}

function renderCharts(report) {
  if (state.charts.vehicle) state.charts.vehicle.destroy();
  if (state.charts.trend) state.charts.trend.destroy();

  const vehicles = report.vehicles;
  document.getElementById('vehicle-chart-empty').classList.toggle('d-none', vehicles.length > 0);
  state.charts.vehicle = new Chart(document.getElementById('expense-by-vehicle'), {
    type: 'bar',
    data: {
      labels: vehicles.map((vehicle) => vehicle.placa),
      datasets: [
        { label: 'Combustivel', data: vehicles.map((vehicle) => vehicle.fuel_cost), backgroundColor: '#4d79ef', borderRadius: 4, maxBarThickness: 26 },
        { label: 'Manutencao', data: vehicles.map((vehicle) => vehicle.maintenance_cost), backgroundColor: '#9ab4fa', borderRadius: 4, maxBarThickness: 26 }
      ]
    },
    options: {
      indexAxis: 'y',
      maintainAspectRatio: false,
      responsive: true,
      scales: {
        x: { stacked: true, beginAtZero: true, grid: { color: '#edf0f5' }, ticks: { callback: (value) => money.format(value), font: { size: 9 } } },
        y: { stacked: true, grid: { display: false }, ticks: { font: { size: 10 } } }
      },
      plugins: { legend: { position: 'bottom', labels: { boxWidth: 9, boxHeight: 9, usePointStyle: true, font: { size: 10 } } } }
    }
  });

  state.charts.trend = new Chart(document.getElementById('monthly-expenses'), {
    type: 'line',
    data: {
      labels: report.trend.map((entry) => monthLabel(entry.month)),
      datasets: [{
        label: 'Gasto total',
        data: report.trend.map((entry) => entry.total_cost),
        borderColor: '#356cf6',
        backgroundColor: 'rgba(53,108,246,.11)',
        fill: true,
        tension: .35,
        pointRadius: 3,
        pointHoverRadius: 5
      }]
    },
    options: {
      maintainAspectRatio: false,
      responsive: true,
      scales: {
        x: { grid: { display: false }, ticks: { font: { size: 9 } } },
        y: { beginAtZero: true, grid: { color: '#edf0f5' }, ticks: { callback: (value) => money.format(value), font: { size: 9 } } }
      },
      plugins: { legend: { display: false } }
    }
  });
}

function renderRanking() {
  const report = state.report;
  if (!report) return;
  const metric = document.getElementById('ranking-metric').value;
  const ranking = report.rankings[metric];
  const costMode = metric === 'cost_per_km';
  const value = (vehicle) => costMode
    ? `${money.format(vehicle.cost_per_km)}/km`
    : money.format(vehicle.total_cost);
  const ordered = ranking.ordered || [ranking.highest, ranking.lowest].filter(Boolean);
  if (!ordered.length) {
    document.getElementById('ranking-summary').innerHTML = '<div class="ranking-empty">Sem dados para este mes.</div>';
    return;
  }
  document.getElementById('ranking-summary').innerHTML = `
    <div class="ranking-column ranking-full"><div class="ranking-label">${costMode ? 'MAIOR PARA MENOR CUSTO POR KM' : 'MAIOR PARA MENOR GASTO TOTAL'}</div>
    ${ordered.map((vehicle, index) => `<div class="ranking-item"><span class="ranking-rank">${String(index + 1).padStart(2, '0')}</span><span class="ranking-description"><strong>${esc(vehicle.placa)} · ${esc(vehicle.modelo)}</strong><small>${index === 0 ? (costMode ? 'Maior custo por km' : 'Maior gasto') : index === ordered.length - 1 ? (costMode ? 'Menor custo por km' : 'Menor gasto') : (costMode ? 'Custo por km' : 'Gasto total')}</small></span><span class="ranking-value">${value(vehicle)}</span></div>`).join('')}
    </div>`;
}

async function loadReport() {
  const monthInput = document.getElementById('report-month');
  if (!monthInput.value) monthInput.value = currentMonth();
  const error = document.getElementById('report-error');
  error.classList.add('d-none');
  try {
    const report = await api(`/api/relatorios/mensal?${monthQuery(monthInput.value, 6)}`);
    renderReport(report);
  } catch (requestError) {
    error.textContent = requestError.message;
    error.classList.remove('d-none');
  }
}

function renderReport(report) {
  const summary = report.current;
  const metrics = [
    ['Gasto total', money.format(summary.total_cost)],
    ['Quilometros rodados', `${quantity.format(summary.km_rodado)} km`],
    ['Litros abastecidos', `${quantity.format(summary.litros)} L`],
    ['Custo medio por km', summary.cost_per_km == null ? 'Sem dados' : `${money.format(summary.cost_per_km)}/km`]
  ];
  document.getElementById('report-summary').innerHTML = metrics.map(([label, value]) => `
    <div class="report-summary-card"><span>${label}</span><strong>${value}</strong></div>`).join('');
  document.getElementById('report-caption').textContent = `Resumo de ${monthLabel(report.month, { month: 'long', year: 'numeric' })}`;
  document.getElementById('report-rows').innerHTML = report.vehicles.map((vehicle) => `
    <tr><td><span class="vehicle-name">${esc(vehicle.placa)}</span><div class="vehicle-sub">${esc(vehicle.modelo)}</div></td>
    <td>${quantity.format(vehicle.km_rodado)} km</td><td>${quantity.format(vehicle.litros)} L</td>
    <td>${vehicle.consumption_km_l == null ? '—' : `${quantity.format(vehicle.consumption_km_l)} km/L`}</td>
    <td>${money.format(vehicle.fuel_cost)}</td><td>${money.format(vehicle.maintenance_cost)}</td>
    <td>${money.format(vehicle.total_cost)}</td><td>${vehicle.cost_per_km == null ? 'Sem dados' : `${money.format(vehicle.cost_per_km)}/km`}</td></tr>`).join('');
  const intervals = report.vehicles.flatMap((vehicle) => (vehicle.consumption_intervals || [])
    .map((interval) => ({ ...interval, placa: vehicle.placa })));
  document.getElementById('consumption-rows').innerHTML = intervals.map((interval) => `
    <tr><td><span class="vehicle-name">${esc(interval.placa)}</span></td>
    <td>${formatDate(interval.data_inicio)} – ${formatDate(interval.data_fim)}</td>
    <td>${quantity.format(interval.dias)}</td><td>${quantity.format(interval.km_rodado)} km</td>
    <td>${quantity.format(interval.litros)} L</td><td>${money.format(interval.valor_total)}</td>
    <td><span class="vehicle-name">${quantity.format(interval.km_l)} km/L</span></td></tr>`).join('');
  document.getElementById('consumption-empty').classList.toggle('d-none', intervals.length > 0);
  document.getElementById('consumption-rows').closest('table').classList.toggle('d-none', intervals.length === 0);
  document.getElementById('report-empty').classList.toggle('d-none', report.vehicles.length > 0);
  document.getElementById('report-rows').closest('table').classList.toggle('d-none', report.vehicles.length === 0);
  const totalChange = percentChange(summary.total_cost, report.previous.total_cost);
  const changeText = totalChange == null ? 'sem base de comparacao no mes anterior'
    : totalChange === 0 ? 'sem variacao no gasto total'
      : `${totalChange > 0 ? 'aumento' : 'reducao'} de ${quantity.format(Math.abs(totalChange))}% no gasto total`;
  document.getElementById('month-comparison').innerHTML = `Comparativo com ${monthLabel(report.previous_month, { month: 'long', year: 'numeric' })}: <strong>${changeText}</strong>. Combustivel: ${money.format(summary.fuel_cost)} (anterior ${money.format(report.previous.fuel_cost)}); manutencao: ${money.format(summary.maintenance_cost)} (anterior ${money.format(report.previous.maintenance_cost)}).`;
}

function vehicleLabel(vehicle) {
  return `${vehicle.placa} · ${vehicle.marca} ${vehicle.modelo}`;
}

function populateVehicleFilters() {
  ['fuel-vehicle-filter', 'maintenance-vehicle-filter'].forEach((id) => {
    const select = document.getElementById(id);
    const current = select.value;
    select.innerHTML = `<option value="">Todos os veiculos</option>${state.vehicles.map((vehicle) => `<option value="${esc(vehicle.id)}">${esc(vehicleLabel(vehicle))}</option>`).join('')}`;
    select.value = current;
  });
}

function vehicleOptions(selectedId) {
  const active = state.vehicles.filter((vehicle) => vehicle.ativo || vehicle.id === selectedId);
  return `<option value="">Selecione...</option>${active.map((vehicle) => `<option value="${esc(vehicle.id)}"${selected(vehicle.id, selectedId)}>${esc(vehicleLabel(vehicle))}${vehicle.ativo ? '' : ' (inativo)'}</option>`).join('')}`;
}

async function loadVehicles() {
  try {
    state.vehicles = await api('/api/veiculos');
    populateVehicleFilters();
    renderVehicles();
  } catch (error) { toast(error.message, true); }
}

function renderVehicles() {
  const search = document.getElementById('vehicle-search').value.trim().toUpperCase();
  const rows = state.vehicles.filter((vehicle) => vehicle.placa.includes(search));
  state.rows.vehicles = state.vehicles;
  document.getElementById('vehicle-count').textContent = `${rows.length} ${rows.length === 1 ? 'veiculo' : 'veiculos'}`;
  document.getElementById('vehicle-rows').innerHTML = rows.map((vehicle) => `
    <tr>
      <td><div class="vehicle-name">${esc(vehicle.marca)} ${esc(vehicle.modelo)}</div><div class="vehicle-sub">${esc(vehicle.ano || 'Ano nao informado')} · ${esc(vehicle.combustivel)}</div></td>
      <td><span class="plate-badge">${esc(vehicle.placa)}</span></td>
      <td>${esc({ caminhao: 'Caminhao', carro: 'Carro', utilitario: 'Utilitario' }[vehicle.tipo] || vehicle.tipo)}</td>
      <td>${quantity.format(Number(vehicle.km_inicial))} km</td>
      <td><span class="status-badge${vehicle.ativo ? '' : ' inactive'}">${vehicle.ativo ? 'Ativo' : 'Inativo'}</span></td>
      <td class="text-end"><button class="table-action" data-edit="vehicle" data-id="${esc(vehicle.id)}" aria-label="Editar ${esc(vehicle.placa)}">Editar</button><button class="table-action" data-history="${esc(vehicle.id)}">Historico</button></td>
    </tr>`).join('');
  document.getElementById('vehicle-empty').classList.toggle('d-none', rows.length > 0);
  document.getElementById('vehicle-rows').closest('table').classList.toggle('d-none', rows.length === 0);
}

function recordFilters(prefix) {
  const vehicle = document.getElementById(`${prefix}-vehicle-filter`).value;
  const from = document.getElementById(`${prefix}-from`).value;
  const to = document.getElementById(`${prefix}-to`).value;
  return new URLSearchParams(Object.entries({ veiculo_id: vehicle, de: from, ate: to }).filter(([, value]) => value));
}

async function loadFuel() {
  try {
    const params = recordFilters('fuel');
    const rows = await api(`/api/abastecimentos?${params}`);
    const ids = [...new Set(rows.map((row) => row.veiculo_id))];
    if (ids.some((id) => !state.vehicles.some((vehicle) => vehicle.id === id))) await loadVehicles();
    state.rows.fuel = rows;
    renderFuel();
  } catch (error) { toast(error.message, true); }
}

function renderFuel() {
  const rows = state.rows.fuel.slice().reverse();
  document.getElementById('fuel-count').textContent = `${rows.length} ${rows.length === 1 ? 'registro' : 'registros'}`;
  document.getElementById('fuel-rows').innerHTML = rows.map((row) => {
    const vehicle = state.vehicles.find((item) => item.id === row.veiculo_id);
    return `<tr><td>${formatDate(row.data)}</td><td><span class="vehicle-name">${esc(vehicle ? vehicle.placa : '—')}</span></td><td>${quantity.format(Number(row.km))}</td><td>${quantity.format(Number(row.litros))} L${row.tanque_cheio ? ' <span class="status-badge">Cheio</span>' : ''}</td><td>${money.format(Number(row.valor_total))}</td><td>${row.km_l == null ? '—' : `${quantity.format(Number(row.km_l))} km/L`}</td><td class="text-end"><button class="table-action" data-edit="fuel" data-id="${esc(row.id)}">Editar</button></td></tr>`;
  }).join('');
  document.getElementById('fuel-empty').classList.toggle('d-none', rows.length > 0);
  document.getElementById('fuel-rows').closest('table').classList.toggle('d-none', rows.length === 0);
}

async function loadMaintenance() {
  try {
    const params = recordFilters('maintenance');
    const typeId = document.getElementById('maintenance-type-filter').value;
    if (typeId) params.set('tipo_id', typeId);
    const [rows, types] = await Promise.all([
      api(`/api/manutencoes?${params}`),
      state.maintenanceTypes.length ? Promise.resolve(state.maintenanceTypes) : api('/api/tipos-manutencao')
    ]);
    state.rows.maintenance = rows;
    state.maintenanceTypes = types;
    const select = document.getElementById('maintenance-type-filter');
    const current = select.value;
    select.innerHTML = `<option value="">Todos os tipos</option>${types.map((type) => `<option value="${esc(type.id)}">${esc(type.nome)}</option>`).join('')}`;
    select.value = current;
    renderMaintenance();
  } catch (error) { toast(error.message, true); }
}

function renderMaintenance() {
  const rows = state.rows.maintenance;
  document.getElementById('maintenance-count').textContent = `${rows.length} ${rows.length === 1 ? 'registro' : 'registros'}`;
  document.getElementById('maintenance-rows').innerHTML = rows.map((row) => `
    <tr><td>${formatDate(row.data)}</td><td><span class="vehicle-name">${esc(row.veiculo && row.veiculo.placa)}</span></td><td><div class="vehicle-name">${esc(row.tipo && row.tipo.nome)}</div><div class="vehicle-sub">${esc(row.descricao)}</div></td><td>${esc(row.local || '—')}</td><td>${quantity.format(Number(row.km))}</td><td>${money.format(Number(row.custo))}</td><td class="text-end"><button class="table-action" data-edit="maintenance" data-id="${esc(row.id)}">Editar</button></td></tr>`).join('');
  document.getElementById('maintenance-empty').classList.toggle('d-none', rows.length > 0);
  document.getElementById('maintenance-rows').closest('table').classList.toggle('d-none', rows.length === 0);
}

function inputField(label, name, value, type = 'text', options = {}) {
  const required = options.required === false ? '' : ' required';
  const col = options.col || 'col-12';
  let control;
  if (options.choices) {
    control = `<select class="form-select" name="${name}"${required}>${options.choices}</select>`;
  } else {
    const min = options.min != null ? ` min="${options.min}"` : '';
    const step = options.step ? ` step="${options.step}"` : '';
    const extra = options.extra || '';
    control = `<input class="form-control" name="${name}" type="${type}" value="${esc(value)}"${min}${step}${extra}${required}>`;
  }
  return `<div class="${col}"><label class="form-label">${label}</label>${control}</div>`;
}

function todayInput() {
  return new Date().toISOString().slice(0, 10);
}

function openForm(kind, record = null) {
  const edit = Boolean(record);
  const titles = { vehicle: edit ? 'Editar veiculo' : 'Novo veiculo', fuel: edit ? 'Editar abastecimento' : 'Novo abastecimento', maintenance: edit ? 'Editar manutencao' : 'Nova manutencao' };
  document.getElementById('modal-title').textContent = titles[kind];
  document.getElementById('form-error').classList.add('d-none');
  const fields = document.getElementById('form-fields');
  const val = (key, fallback = '') => record && record[key] != null ? record[key] : fallback;

  if (kind === 'vehicle') {
    fields.innerHTML = [
      inputField('Placa', 'placa', val('placa'), 'text', { col: 'col-sm-6', extra: ' maxlength="8" placeholder="ABC1D23" autocapitalize="characters"' }),
      inputField('Tipo', 'tipo', '', 'text', { col: 'col-sm-6', choices: ['<option value="">Selecione...</option>', ...[['caminhao','Caminhao'],['carro','Carro'],['utilitario','Utilitario']].map(([value,label]) => `<option value="${value}"${selected(val('tipo'),value)}>${label}</option>`)].join('') }),
      inputField('Marca', 'marca', val('marca'), 'text', { col: 'col-sm-6' }),
      inputField('Modelo', 'modelo', val('modelo'), 'text', { col: 'col-sm-6' }),
      inputField('Ano', 'ano', val('ano'), 'number', { col: 'col-sm-6', min: '1900', step: '1', required: false }),
      inputField('Combustivel', 'combustivel', val('combustivel', 'Diesel'), 'text', { col: 'col-sm-6' }),
      inputField('Quilometragem inicial', 'km_inicial', val('km_inicial', '0'), 'number', { col: 'col-12', min: '0', step: '0.1' }),
      edit ? inputField('Status', 'ativo', '', 'text', { col: 'col-12', choices: `<option value="true"${selected(String(val('ativo')), 'true')}>Ativo</option><option value="false"${selected(String(val('ativo')), 'false')}>Inativo</option>` }) : ''
    ].join('');
  } else if (kind === 'fuel') {
    fields.innerHTML = [
      inputField('Veiculo', 'veiculo_id', '', 'text', { choices: vehicleOptions(val('veiculo_id')) }),
      inputField('Data', 'data', val('data', todayInput()), 'date', { col: 'col-sm-6' }),
      inputField('Quilometragem', 'km', val('km'), 'number', { col: 'col-sm-6', min: '0', step: '0.1' }),
      inputField('Litros', 'litros', val('litros'), 'number', { col: 'col-sm-6', min: '0.001', step: '0.001' }),
      inputField('Preco por litro (R$)', 'preco_litro', val('preco_litro'), 'number', { col: 'col-sm-6', min: '0.001', step: '0.001' }),
      inputField('Valor total (R$)', 'valor_total', val('valor_total'), 'number', { col: 'col-sm-6', min: '0.01', step: '0.01' }),
      inputField('Posto', 'posto', val('posto'), 'text', { col: 'col-sm-6', required: false }),
      `<div class="col-12"><div class="form-check"><input id="tank-full" class="form-check-input" name="tanque_cheio" type="checkbox"${val('tanque_cheio') ? ' checked' : ''}><label class="form-check-label small" for="tank-full">Tanque cheio</label></div></div>`,
      inputField('Observacao', 'observacao', val('observacao'), 'text', { required: false })
    ].join('');
  } else {
    fields.innerHTML = [
      inputField('Veiculo', 'veiculo_id', '', 'text', { choices: vehicleOptions(val('veiculo_id')) }),
      inputField('Data', 'data', val('data', todayInput()), 'date', { col: 'col-sm-6' }),
      inputField('Quilometragem', 'km', val('km'), 'number', { col: 'col-sm-6', min: '0', step: '0.1' }),
      inputField('Tipo de manutencao', 'tipo_id', '', 'text', { choices: `<option value="">Selecione...</option>${state.maintenanceTypes.map((type) => `<option value="${esc(type.id)}"${selected(val('tipo_id'),type.id)}>${esc(type.nome)}</option>`).join('')}` }),
      inputField('Local / oficina', 'local', val('local'), 'text', { col: 'col-sm-6', required: false }),
      inputField('Custo (R$)', 'custo', val('custo', '0'), 'number', { col: 'col-sm-6', min: '0', step: '0.01' }),
      inputField('Descricao do servico', 'descricao', val('descricao'), 'text', { extra: ' maxlength="1000"' })
    ].join('');
  }

  recordForm.dataset.kind = kind;
  recordForm.dataset.id = record ? record.id : '';
  if (kind === 'fuel') {
    const liters = recordForm.elements.litros;
    const price = recordForm.elements.preco_litro;
    const total = recordForm.elements.valor_total;
    const calculate = () => {
      if (liters.value && price.value) total.value = (Number(liters.value) * Number(price.value)).toFixed(2);
    };
    liters.addEventListener('input', calculate);
    price.addEventListener('input', calculate);
  }
  modal.show();
}

function formValues(kind) {
  const data = Object.fromEntries(new FormData(recordForm).entries());
  if (kind === 'vehicle') {
    data.placa = data.placa.toUpperCase().replace(/[\s-]/g, '');
    data.km_inicial = Number(data.km_inicial);
    data.ano = data.ano ? Number(data.ano) : null;
    if (recordForm.dataset.id) data.ativo = data.ativo === 'true';
  } else if (kind === 'fuel') {
    data.km = Number(data.km);
    data.litros = Number(data.litros);
    data.preco_litro = Number(data.preco_litro);
    data.valor_total = Number(data.valor_total);
    data.tanque_cheio = recordForm.elements.tanque_cheio.checked;
  } else {
    data.km = Number(data.km);
    data.tipo_id = Number(data.tipo_id);
    data.custo = Number(data.custo);
  }
  return data;
}

document.getElementById('login-form').addEventListener('submit', async (event) => {
  event.preventDefault();
  const button = event.currentTarget.querySelector('button[type=submit]');
  button.disabled = true;
  document.getElementById('login-error').classList.add('d-none');
  try {
    const result = await api('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email: document.getElementById('login-email').value.trim(), password: document.getElementById('login-password').value })
    });
    localStorage.setItem(TOKEN_KEY, result.access_token);
    await startApp(result.user);
  } catch (error) { showLoginError(error.message); }
  finally { button.disabled = false; }
});

document.getElementById('logout-button').addEventListener('click', signOut);
document.getElementById('vehicle-search').addEventListener('input', renderVehicles);
document.getElementById('record-form').addEventListener('submit', async (event) => {
  event.preventDefault();
  const kind = recordForm.dataset.kind;
  const id = recordForm.dataset.id;
  const paths = { vehicle: '/api/veiculos', fuel: '/api/abastecimentos', maintenance: '/api/manutencoes' };
  const errorBox = document.getElementById('form-error');
  const submit = recordForm.querySelector('button[type=submit]');
  errorBox.classList.add('d-none');
  submit.disabled = true;
  try {
    await api(`${paths[kind]}${id ? `/${encodeURIComponent(id)}` : ''}`, {
      method: id ? 'PUT' : 'POST',
      body: JSON.stringify(formValues(kind))
    });
    modal.hide();
    toast('Registro salvo com sucesso.');
    if (kind === 'vehicle') await loadVehicles();
    if (kind === 'fuel') await loadFuel();
    if (kind === 'maintenance') await loadMaintenance();
  } catch (error) {
    errorBox.textContent = error.message;
    errorBox.classList.remove('d-none');
  } finally { submit.disabled = false; }
});

document.addEventListener('click', (event) => {
  const screenTarget = event.target.closest('[data-screen]');
  if (screenTarget) {
    event.preventDefault();
    setScreen(screenTarget.dataset.screen);
    return;
  }
  const action = event.target.closest('[data-action]');
  if (action) {
    const kind = { 'new-vehicle': 'vehicle', 'new-fuel': 'fuel', 'new-maintenance': 'maintenance' }[action.dataset.action];
    if (kind) {
      if (kind === 'maintenance' && !state.maintenanceTypes.length) {
        api('/api/tipos-manutencao').then((types) => { state.maintenanceTypes = types; openForm(kind); }).catch((error) => toast(error.message, true));
      } else openForm(kind);
    }
    if (action.dataset.action === 'filter-fuel') loadFuel();
    if (action.dataset.action === 'filter-maintenance') loadMaintenance();
    return;
  }
  const edit = event.target.closest('[data-edit]');
  if (edit) {
    const rows = state.rows[edit.dataset.edit === 'vehicle' ? 'vehicles' : edit.dataset.edit];
    const record = rows.find((row) => row.id === edit.dataset.id);
    if (record) {
      if (edit.dataset.edit === 'maintenance' && !state.maintenanceTypes.length) {
        api('/api/tipos-manutencao').then((types) => { state.maintenanceTypes = types; openForm(edit.dataset.edit, record); }).catch((error) => toast(error.message, true));
      } else openForm(edit.dataset.edit, record);
    }
    return;
  }
  const history = event.target.closest('[data-history]');
  if (history) {
    setScreen('maintenance');
    document.getElementById('maintenance-vehicle-filter').value = history.dataset.history;
    loadMaintenance();
  }
});

document.getElementById('fuel-vehicle-filter').addEventListener('change', loadFuel);
document.getElementById('maintenance-vehicle-filter').addEventListener('change', loadMaintenance);
document.getElementById('dashboard-month').addEventListener('change', loadDashboard);
document.getElementById('trend-months').addEventListener('change', loadDashboard);
document.getElementById('ranking-metric').addEventListener('change', renderRanking);
document.getElementById('report-month').addEventListener('change', loadReport);

async function startApp(user) {
  state.user = user;
  document.getElementById('user-email').textContent = user.email || '';
  document.getElementById('today-label').textContent = new Intl.DateTimeFormat('pt-BR', { dateStyle: 'full' }).format(new Date());
  loginScreen.classList.add('d-none');
  appScreen.classList.remove('d-none');
  try {
    state.vehicles = await api('/api/veiculos');
    state.maintenanceTypes = await api('/api/tipos-manutencao');
    populateVehicleFilters();
    setScreen('dashboard');
  } catch (error) {
    signOut();
    showLoginError(error.message);
  }
}

async function initialize() {
  const token = localStorage.getItem(TOKEN_KEY);
  if (!token) return;
  try {
    const user = await api('/api/auth/me');
    await startApp(user);
  } catch {
    localStorage.removeItem(TOKEN_KEY);
  }
}

initialize();
