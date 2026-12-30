async function loadFuel() {
  const { state } = window.Frota;
  try {
    const params = recordFilters('fuel');
    const rows = await api(`/api/abastecimentos?${params}`);
    state.rows.fuel = rows;
    renderFuel();
  } catch (error) { toast(error.message, true); }
}

async function initializeFuel() {
  const { state } = window.Frota;
  try {
    const [vehicles, drivers] = await Promise.all([
      api('/api/veiculos'),
      api('/api/motoristas')
    ]);
    state.vehicles = vehicles;
    state.drivers = drivers;
    const select = document.getElementById('fuel-vehicle-filter');
    select.innerHTML = `<option value="">Todos os veiculos</option>${state.vehicles.map((vehicle) => `<option value="${esc(vehicle.id)}">${esc(vehicle.placa)} · ${esc(vehicle.marca)} ${esc(vehicle.modelo)}</option>`).join('')}`;
    await loadFuel();
  } catch (error) { toast(error.message, true); }
}

function renderFuel() {
  const { state, money, quantity } = window.Frota;
  const rows = state.rows.fuel.slice().reverse();
  document.getElementById('fuel-count').textContent = `${rows.length} ${rows.length === 1 ? 'registro' : 'registros'}`;
  document.getElementById('fuel-rows').innerHTML = rows.map((row) => {
    const vehicle = state.vehicles.find((item) => item.id === row.veiculo_id);
    const driver = state.drivers.find((item) => item.id === row.motorista_id);
    return `<tr>
              <td>${formatDate(row.data)}</td>
              <td>
                <span class="vehicle-name">${esc(vehicle ? vehicle.placa : '—')}</span>
              </td>
              <td>
                <span class="driver-name">${esc(driver ? driver.nome : '—')}</span>
              </td>
              <td>${quantity.format(Number(row.km))}</td>
              <td>${quantity.format(Number(row.litros))} L${row.tanque_cheio ? ' <span class="status-badge">Cheio</span>' : ''}</td>
              <td>${money.format(Number(row.valor_total))}</td><td>${row.km_l == null ? '—' : `${quantity.format(Number(row.km_l))} km/L`}</td>
              <td class="text-end">
                <button class="table-action" data-delete="fuel" data-id="${esc(row.id)}" aria-label="Excluir abastecimento de ${formatDate(row.data)}">Excluir</button>
                <button class="table-action" data-edit="fuel" data-id="${esc(row.id)}">Editar</button>
              </td>
            </tr>`;
  }).join('');
  document.getElementById('fuel-empty').classList.toggle('d-none', rows.length > 0);
  document.getElementById('fuel-rows').closest('table').classList.toggle('d-none', rows.length === 0);
}

document.getElementById('fuel-vehicle-filter').addEventListener('change', loadFuel);
document.querySelector('[data-action="filter-fuel"]').addEventListener('click', loadFuel);
Frota.requireAuth().then(initializeFuel).catch((error) => Frota.toast(error.message, true));
