proteger(100);

function vehicleLabel(vehicle) {
  return `${vehicle.placa} · ${vehicle.marca} ${vehicle.modelo}`;
}

// function populateVehicleFilters() {
//   const { state } = window.Frota;
//   ['fuel-vehicle-filter', 'maintenance-vehicle-filter'].forEach((id) => {
//     const select = document.getElementById(id);
//     const current = select.value;
//     select.innerHTML = `<option value="">Todos os veículos</option>${state.vehicles.map((vehicle) => `<option value="${esc(vehicle.id)}">${esc(vehicleLabel(vehicle))}</option>`).join('')}`;
//     select.value = current;
//   });
// }

function vehicleOptions(selectedId) {
  const { state } = window.Frota;
  const active = state.vehicles.filter((vehicle) => vehicle.ativo || vehicle.id === selectedId);
  return `<option value="">Selecione...</option>${active.map((vehicle) => `<option value="${esc(vehicle.id)}"${selected(vehicle.id, selectedId)}>${esc(vehicleLabel(vehicle))}${vehicle.ativo ? '' : ' (inativo)'}</option>`).join('')}`;
}

async function loadVehicles() {
  const { state } = window.Frota;
  try {
    state.vehicles = await api('/api/veiculos');
    renderVehicles();
  } catch (error) { toast(error.message, true); }
}

function renderVehicles() {
  const { state, quantity } = window.Frota;
  const search = document.getElementById('vehicle-search').value.trim().toUpperCase() || '';
  const rows = state.vehicles.filter((vehicle) => vehicle.placa.includes(search));

  state.rows.vehicles = state.vehicles;
  document.getElementById('vehicle-count').textContent = `${rows.length} ${rows.length === 1 ? 'veiculo' : 'veiculos'}`;
  document.getElementById('vehicle-rows').innerHTML = rows.map((vehicle) => `
    <tr>
      <td><div class="vehicle-name">${esc(vehicle.marca)} ${esc(vehicle.modelo)}</div><div class="vehicle-sub">${esc(vehicle.ano || 'Ano não informado')} · ${esc(vehicle.combustivel)}</div></td>
      <td><span class="plate-badge">${esc(vehicle.placa)}</span></td>
      <td>${esc({ caminhao: 'Caminhão', carro: 'Carro', utilitario: 'Utilitário' }[vehicle.tipo] || vehicle.tipo)}</td>
      <td>${quantity.format(Number(vehicle.km_inicial))} km</td>
      <td><span class="status-badge${vehicle.ativo ? '' : ' inactive'}">${vehicle.ativo ? 'Ativo' : 'Inativo'}</span></td>
      <td class="text-end">
        <button class="table-action" data-delete="vehicle" data-id="${esc(vehicle.id)}" aria-label="Excluir ${esc(vehicle.placa)}">Excluir</button>
        <button class="table-action" data-edit="vehicle" data-id="${esc(vehicle.id)}" aria-label="Editar ${esc(vehicle.placa)}">Editar</button>
        <a class="table-action" href="/maintenance.html?veiculo_id=${encodeURIComponent(vehicle.id)}">Historico</a>
        </td>
    </tr>`).join('');
  document.getElementById('vehicle-empty').classList.toggle('d-none', rows.length > 0);
  document.getElementById('vehicle-rows').closest('table').classList.toggle('d-none', rows.length === 0);
}

document.getElementById('vehicle-search').addEventListener('input', renderVehicles);

const frota = window.Frota;
frota.requireAuth()
  .then(() => loadVehicles())
  .catch((error) => frota.toast(error.message, true));