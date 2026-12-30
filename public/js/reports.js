proteger(100);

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
  const { money, quantity } = window.Frota;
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
  const changeText = totalChange == null ? 'sem base de comparação no mês anterior'
    : totalChange === 0 ? 'sem variação no gasto total'
      : `${totalChange > 0 ? 'aumento' : 'reducao'} de ${quantity.format(Math.abs(totalChange))}% no gasto total`;
  document.getElementById('month-comparison').innerHTML = `Comparativo com ${monthLabel(report.previous_month, { month: 'long', year: 'numeric' })}: <strong>${changeText}</strong>. Combustível: ${money.format(summary.fuel_cost)} (anterior ${money.format(report.previous.fuel_cost)}); manutenção: ${money.format(summary.maintenance_cost)} (anterior ${money.format(report.previous.maintenance_cost)}).`;
}

document.getElementById('report-month').addEventListener('change', loadReport);
Frota.requireAuth().then(loadReport).catch((error) => {
  const alert = document.getElementById('report-error');
  if (alert) {
    alert.textContent = error.message;
    alert.classList.remove('d-none');
  }
});
