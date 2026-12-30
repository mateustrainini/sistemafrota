async function loadDashboard() {
  const monthInput = document.getElementById('dashboard-month');
  if (!monthInput.value) monthInput.value = currentMonth();
  const months = Number(document.getElementById('trend-months').value || 6);
  const error = document.getElementById('dashboard-error');
  error.classList.add('d-none');
  try {
    window.Frota.state.report = await api(`/api/relatorios/mensal?${monthQuery(monthInput.value, months)}`);
    renderDashboard();
  } catch (requestError) {
    error.textContent = requestError.message;
    error.classList.remove('d-none');
  }
}

function variationMarkup(current, previous, metricKey) {
  if (current == null || previous == null) return '<span>Sem base de comparação</span>';
  const change = percentChange(Number(current || 0), Number(previous || 0));
  if (change == null) return '<span>Novo neste mês</span>';
  if (change === 0) return '<span>Sem variação vs. mês anterior</span>';
  const costMetric = ['fuel_cost', 'maintenance_cost', 'cost_per_km'].includes(metricKey);
  const className = (costMetric ? change < 0 : change > 0) ? 'positive' : 'negative';
  return `<span class="${className}">${change > 0 ? '+' : ''}${quantity.format(change)}%</span> vs. mês anterior`;
}

function renderDashboard() {
  const { state, money, quantity } = window.Frota;
  const report = state.report;
  if (!report) return;
  const metrics = [
    { label: 'Km rodados', value: report.current.km_rodado == null ? '—' : `${quantity.format(report.current.km_rodado)} km`, symbol: '↗', key: 'km_rodado' },
    { label: 'Litros abastecidos', value: `${quantity.format(report.current.litros)} L`, symbol: '◉', key: 'litros' },
    { label: 'Gasto com combustível', value: money.format(report.current.fuel_cost), symbol: 'R$', key: 'fuel_cost' },
    { label: 'Gasto com manutenção', value: money.format(report.current.maintenance_cost), symbol: '⚙', key: 'maintenance_cost' },
    { label: 'Custo por km', value: report.current.cost_per_km == null ? 'Sem dados' : `${money.format(report.current.cost_per_km)}/km`, symbol: '⌁', key: 'cost_per_km' }
  ];
  document.getElementById('dashboard-metrics').innerHTML = metrics.map((metric) => `
    <div class="col-6 col-md-4 col-xxl">
      <div class="metric-card">
        <div class="metric-top">
          <span>${metric.label}</span>
          <span class="metric-symbol">${metric.symbol}</span>
        </div>
        <div class="metric-value">${metric.value}</div>
        <div class="metric-change">${variationMarkup(report.current[metric.key], report.previous[metric.key], metric.key)}</div>
      </div>
    </div>`).join('');
  renderCharts(report);
  renderRanking();
}

function renderCharts(report) {
  const { state, money } = window.Frota;
  if (state.charts.vehicle) state.charts.vehicle.destroy();
  if (state.charts.trend) state.charts.trend.destroy();
  const vehicles = report.vehicles;
  document.getElementById('vehicle-chart-empty').classList.toggle('d-none', vehicles.length > 0);
  state.charts.vehicle = new Chart(document.getElementById('expense-by-vehicle'), {
    type: 'bar',
    data: {
      labels: vehicles.map((vehicle) => vehicle.placa),
      datasets: [
        { label: 'Combustível', data: vehicles.map((vehicle) => vehicle.fuel_cost), backgroundColor: '#17283D', borderRadius: 4, maxBarThickness: 26 },
        { label: 'Manutenção', data: vehicles.map((vehicle) => vehicle.maintenance_cost), backgroundColor: '#C58B68', borderRadius: 4, maxBarThickness: 26 }
      ]
    },
    options: {
      indexAxis: 'y', maintainAspectRatio: false, responsive: true,
      scales: {
        x: { stacked: true, beginAtZero: true, grid: { color: '#E1E5E8' }, ticks: { callback: (value) => money.format(value), font: { size: 9 } } },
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
        label: 'Gasto total', data: report.trend.map((entry) => entry.total_cost),
        borderColor: '#31536B', backgroundColor: 'rgba(49,83,107,.12)', fill: true,
        tension: .35, pointRadius: 3, pointHoverRadius: 5
      }]
    },
    options: {
      maintainAspectRatio: false, responsive: true,
      scales: {
        x: { grid: { display: false }, ticks: { font: { size: 9 } } },
        y: { beginAtZero: true, grid: { color: '#E1E5E8' }, ticks: { callback: (value) => money.format(value), font: { size: 9 } } }
      },
      plugins: { legend: { display: false } }
    }
  });
}

function renderRanking() {
  const { state, money } = window.Frota;
  const report = state.report;
  if (!report) return;
  const metric = document.getElementById('ranking-metric').value;
  const ranking = report.rankings[metric];
  const costMode = metric === 'cost_per_km';
  const value = (vehicle) => costMode ? `${money.format(vehicle.cost_per_km)}/km` : money.format(vehicle.total_cost);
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

document.getElementById('dashboard-month').addEventListener('change', loadDashboard);
document.getElementById('trend-months').addEventListener('change', loadDashboard);
document.getElementById('ranking-metric').addEventListener('change', renderRanking);
Frota.requireAuth().then(loadDashboard).catch((error) => {
  const alert = document.getElementById('dashboard-error');
  if (alert) {
    alert.textContent = error.message;
    alert.classList.remove('d-none');
  }
});
