proteger(100);

async function loadMaintenance() {
  const { state } = window.Frota;
  try {
    const params = recordFilters('maintenance');
    const typeId = document.getElementById('maintenance-type-filter').value;
    if (typeId) params.set('tipo_id', typeId);
    const [rows, types] = await Promise.all([
      api(`/api/manutencoes?${params}`),
      state.maintenanceTypes.length
        ? Promise.resolve(state.maintenanceTypes)
        : api('/api/tipos-manutencao')
    ]);
    state.rows.maintenance = rows;
    state.maintenanceTypes = types;
    const select = document.getElementById('maintenance-type-filter');
    const current = select.value;
    select.innerHTML = `
          <option value="">Todos os tipos</option>
          ${types.map((type) => `
            <option value="${esc(type.id)}">${esc(type.nome)}</option>`)
        .join('')}`;
    select.value = current;
    renderMaintenance();
  } catch (error) { toast(error.message, true); }
}

function renderMaintenance() {
  const { state, money, quantity } = window.Frota;
  const rows = state.rows.maintenance;
  document.getElementById('maintenance-count').textContent = `${rows.length} ${rows.length === 1 ? 'registro' : 'registros'}`;
  document.getElementById('maintenance-rows').innerHTML = rows.map((row) => `
    <tr><td>${formatDate(row.data)}</td><td><span class="vehicle-name">${esc(row.veiculo && row.veiculo.placa)}</span></td><td><div class="vehicle-name">${esc(row.tipo && row.tipo.nome)}</div><div class="vehicle-sub">${esc(row.descricao)}</div></td><td>${esc(row.local || '—')}</td><td>${quantity.format(Number(row.km))}</td><td>${money.format(Number(row.custo))}</td><td class="text-end"><button class="table-action" data-delete="maintenance" data-id="${esc(row.id)}" aria-label="Excluir manutenção de ${formatDate(row.data)}">Excluir</button><button class="table-action" data-edit="maintenance" data-id="${esc(row.id)}">Editar</button></td></tr>`).join('');
  document.getElementById('maintenance-empty').classList.toggle('d-none', rows.length > 0);
  document.getElementById('maintenance-rows').closest('table').classList.toggle('d-none', rows.length === 0);
}

async function initializeMaintenance() {
  const { state } = Frota;
  try {
    const [vehicles, types] = await Promise.all([
      api('/api/veiculos'),
      api('/api/tipos-manutencao')
    ]);
    state.vehicles = vehicles;
    state.maintenanceTypes = types;
    const vehicleFilter = document.getElementById('maintenance-vehicle-filter');
    vehicleFilter.innerHTML = `<option value="">Todos os veiculos</option>${vehicles.map((vehicle) => `<option value="${esc(vehicle.id)}">${esc(vehicle.placa)} · ${esc(vehicle.marca)} ${esc(vehicle.modelo)}</option>`).join('')}`;
    const requestedVehicle = new URLSearchParams(window.location.search).get('veiculo_id');
    if (requestedVehicle) vehicleFilter.value = requestedVehicle;
    const typeFilter = document.getElementById('maintenance-type-filter');
    typeFilter.innerHTML = `<option value="">Todos os tipos</option>${types.map((type) => `<option value="${esc(type.id)}">${esc(type.nome)}</option>`).join('')}`;
    await loadMaintenance();
  } catch (error) { Frota.toast(error.message, true); }
}

document.getElementById('maintenance-vehicle-filter').addEventListener('change', loadMaintenance);
document.getElementById('maintenance-type-filter').addEventListener('change', loadMaintenance);
document.querySelector('[data-action="filter-maintenance"]').addEventListener('click', loadMaintenance);
Frota.requireAuth().then(initializeMaintenance).catch((error) => Frota.toast(error.message, true));
