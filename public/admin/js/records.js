const recordModal = new bootstrap.Modal(document.getElementById('record-modal'));
const recordForm = document.getElementById('record-form');

function inputField(label, name, value, type = 'text', options = {}) {
  const required = options.required === false ? '' : ' required';
  const col = options.col || 'col-12';
  const control = options.choices
    ? `<select class="form-select" name="${name}"${required}>${options.choices}</select>`
    : `<input class="form-control" name="${name}" type="${type}" value="${Frota.esc(value)}"${options.min != null ? ` min="${options.min}"` : ''}${options.step ? ` step="${options.step}"` : ''}${options.extra || ''}${required}>`;
  return `<div class="${col}"><label class="form-label">${label}</label>${control}</div>`;
}

function vehicleOptions(selectedId) {
  const vehicles = Frota.state.vehicles.filter((vehicle) => vehicle.ativo || vehicle.id === selectedId);
  return `<option value="">Selecione...</option>${vehicles.map((vehicle) => `<option value="${Frota.esc(vehicle.id)}"${Frota.selected(vehicle.id, selectedId)}>${Frota.esc(`${vehicle.placa} · ${vehicle.marca} ${vehicle.modelo}`)}${vehicle.ativo ? '' : ' (inativo)'}</option>`).join('')}`;
}

function driverOptions(selectedId) {
  const drivers = Frota.state.drivers.filter((driver) => driver.ativo || driver.id === selectedId);
  return `<option value="">Selecione...</option>${drivers.map((driver) => `<option value="${Frota.esc(driver.id)}"${Frota.selected(driver.id, selectedId)}>${Frota.esc(`${driver.nome}`)}${driver.ativo ? '' : ' (inativo)'}</option>`).join('')}`;
}

function recordFilters(prefix) {
  const vehicle = document.getElementById(`${prefix}-vehicle-filter`).value;
  // const driver = document.getElementById(`${prefix}-driver-filter`).value;
  const from = document.getElementById(`${prefix}-from`).value;
  const to = document.getElementById(`${prefix}-to`).value;
  return new URLSearchParams(Object.entries({ veiculo_id: vehicle, de: from, ate: to }).filter(([, value]) => value));
}

function todayInput() {
  return new Date().toISOString().slice(0, 10);
}

function openForm(kind, record = null) {
  const state = Frota.state;
  const edit = Boolean(record);
  const titles = { vehicle: edit ? 'Editar veiculo' : 'Novo veiculo', fuel: edit ? 'Editar abastecimento' : 'Novo abastecimento', maintenance: edit ? 'Editar manutencao' : 'Nova manutencao' };
  document.getElementById('modal-title').textContent = titles[kind];
  document.getElementById('form-error').classList.add('d-none');
  const fields = document.getElementById('form-fields');
  const val = (key, fallback = '') => record && record[key] != null ? record[key] : fallback;

  if (kind === 'vehicle') {
    fields.innerHTML = [
      inputField('Placa', 'placa', val('placa'), 'text', { col: 'col-sm-6', extra: ' maxlength="8" placeholder="ABC1D23" autocapitalize="characters"' }),
      inputField('Tipo', 'tipo', '', 'text', { col: 'col-sm-6', choices: ['<option value="">Selecione...</option>', ...[['caminhao','Caminhao'],['carro','Carro'],['utilitario','Utilitario']].map(([value,label]) => `<option value="${value}"${Frota.selected(val('tipo'),value)}>${label}</option>`)].join('') }),
      inputField('Marca', 'marca', val('marca'), 'text', { col: 'col-sm-6' }),
      inputField('Modelo', 'modelo', val('modelo'), 'text', { col: 'col-sm-6' }),
      inputField('Ano', 'ano', val('ano'), 'number', { col: 'col-sm-6', min: '1900', step: '1', required: false }),
      inputField('Combustivel', 'combustivel', val('combustivel', 'Diesel'), 'text', { col: 'col-sm-6' }),
      inputField('Quilometragem inicial', 'km_inicial', val('km_inicial', '0'), 'number', { col: 'col-12', min: '0', step: '0.1' }),
      edit ? inputField('Status', 'ativo', '', 'text', { col: 'col-12', choices: `<option value="true"${Frota.selected(String(val('ativo')), 'true')}>Ativo</option><option value="false"${Frota.selected(String(val('ativo')), 'false')}>Inativo</option>` }) : ''
    ].join('');
  } else if (kind === 'fuel') {
    fields.innerHTML = [
      inputField('Veiculo', 'veiculo_id', '', 'text', { choices: vehicleOptions(val('veiculo_id')) }),
      inputField('Motorista', 'motorista_id', '', 'text', { choices: driverOptions(val('motorista_id')) }),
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
      inputField('Tipo de manutencao', 'tipo_id', '', 'text', { choices: `<option value="">Selecione...</option>${state.maintenanceTypes.map((type) => `<option value="${Frota.esc(type.id)}"${Frota.selected(val('tipo_id'),type.id)}>${Frota.esc(type.nome)}</option>`).join('')}` }),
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
  recordModal.show();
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

document.addEventListener('click', async (event) => {
  const action = event.target.closest('[data-action]');
  const kinds = { 'new-vehicle': 'vehicle', 'new-fuel': 'fuel', 'new-maintenance': 'maintenance' };
  if (action && kinds[action.dataset.action]) {
    const kind = kinds[action.dataset.action];
    try {
      if (kind === 'fuel' && !Frota.state.drivers.length) {
        Frota.state.drivers = await Frota.api('/api/motoristas');
      }
      if (kind === 'maintenance' && !Frota.state.maintenanceTypes.length) {
        Frota.state.maintenanceTypes = await Frota.api('/api/tipos-manutencao');
      }
      openForm(kind);
    } catch (error) { Frota.toast(error.message, true); }
    return;
  }

  const edit = event.target.closest('[data-edit]');
  if (!edit) return;
  const records = Frota.state.rows[edit.dataset.edit === 'vehicle' ? 'vehicles' : edit.dataset.edit];
  const record = records.find((row) => row.id === edit.dataset.id);
  if (!record) return;
  try {
    if (edit.dataset.edit === 'fuel' && !Frota.state.drivers.length) {
      Frota.state.drivers = await Frota.api('/api/motoristas');
    }
    if (edit.dataset.edit === 'maintenance' && !Frota.state.maintenanceTypes.length) {
      Frota.state.maintenanceTypes = await Frota.api('/api/tipos-manutencao');
    }
    openForm(edit.dataset.edit, record);
  } catch (error) { Frota.toast(error.message, true); }
});

recordForm.addEventListener('submit', async (event) => {
  event.preventDefault();
  const kind = recordForm.dataset.kind;
  const id = recordForm.dataset.id;
  const paths = { vehicle: '/api/veiculos', fuel: '/api/abastecimentos', maintenance: '/api/manutencoes' };
  const errorBox = document.getElementById('form-error');
  const submit = recordForm.querySelector('button[type=submit]');
  errorBox.classList.add('d-none');
  submit.disabled = true;
  try {
    await Frota.api(`${paths[kind]}${id ? `/${encodeURIComponent(id)}` : ''}`, {
      method: id ? 'PUT' : 'POST',
      body: JSON.stringify(formValues(kind))
    });
    recordModal.hide();
    window.location.reload();
  } catch (error) {
    errorBox.textContent = error.message;
    errorBox.classList.remove('d-none');
  } finally { submit.disabled = false; }
});
