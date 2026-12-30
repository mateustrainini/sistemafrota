proteger(100);

const driverModal = new bootstrap.Modal(document.getElementById('driver-modal'));
const driverForm = document.getElementById('driver-form');

function formatCpf(value) {
  const cpf = String(value || '').replace(/\D/g, '');
  return cpf.length === 11 ? `${cpf.slice(0, 3)}.${cpf.slice(3, 6)}.${cpf.slice(6, 9)}-${cpf.slice(9)}` : cpf;
}

function formatPhone(value) {
  const phone = String(value || '').replace(/\D/g, '');
  if (phone.length === 11) return `(${phone.slice(0, 2)}) ${phone.slice(2, 7)}-${phone.slice(7)}`;
  if (phone.length === 10) return `(${phone.slice(0, 2)}) ${phone.slice(2, 6)}-${phone.slice(6)}`;
  return phone;
}

function field(label, name, value, type = 'text', options = {}) {
  const { esc } = window.Frota;
  const required = options.required === false ? '' : ' required';
  const col = options.col || 'col-12';
  const extra = options.extra || '';
  return `<div class="${col}"><label class="form-label">${label}</label><input class="form-control" name="${name}" type="${type}" value="${esc(value || '')}"${extra}${required}></div>`;
}

function openDriverForm(record = null) {
  const edit = Boolean(record);
  document.getElementById('driver-modal-title').textContent = edit ? 'Editar motorista' : 'Novo motorista';
  document.getElementById('driver-form-error').classList.add('d-none');
  const val = (key, fallback = '') => record && record[key] != null ? record[key] : fallback;
  document.getElementById('driver-fields').innerHTML = [
    field('Nome completo', 'nome', val('nome'), 'text', { col: 'col-12', extra: ' maxlength="160"' }),
    field('CPF', 'cpf', val('cpf'), 'text', { col: 'col-sm-6', extra: ' maxlength="14" inputmode="numeric" placeholder="000.000.000-00"' }),
    field('CNH', 'cnh', val('cnh'), 'text', { col: 'col-sm-6', extra: ' maxlength="11" inputmode="numeric"', required: false }),
    field('Categoria', 'categoria', val('categoria'), 'text', { col: 'col-sm-4', extra: ' maxlength="10" placeholder="AB"', required: false }),
    field('Telefone', 'telefone', val('telefone'), 'tel', { col: 'col-sm-4', extra: ' maxlength="20"', required: false }),
    field('E-mail', 'email', val('email'), 'email', { col: 'col-sm-4', extra: ' maxlength="160"' }),
    field('Validade da CNH', 'validade_cnh', val('validade_cnh'), 'date', { col: 'col-sm-6', required: false }),
    edit ? `<div class="col-sm-6"><label class="form-label">Status</label><select class="form-select" name="ativo"><option value="true"${selected(String(val('ativo')), 'true')}>Ativo</option><option value="false"${selected(String(val('ativo')), 'false')}>Inativo</option></select></div>` : ''
  ].join('');
  driverForm.dataset.id = record ? record.id : '';
  driverModal.show();
}

async function loadDrivers() {
  const { state } = window.Frota;
  try {
    state.drivers = await api('/api/motoristas');
    renderDrivers();
  } catch (error) { toast(error.message, true); }
}

function renderDrivers() {
  const { state } = window.Frota;

  const search = document.getElementById('driver-search').value.trim().toUpperCase();
  const digits = search.replace(/\D/g, '');
  const rows = state.drivers.filter((driver) =>
    driver.nome.toUpperCase().includes(search) || (digits && String(driver.cpf || '').includes(digits)));

  document.getElementById('driver-count').textContent = `${rows.length} ${rows.length === 1 ? 'perfil' : 'perfis'}`;

  document.getElementById('driver-rows').innerHTML = rows.map((driver) => {
    const badge = driver.tipo === 100 ? ' <span class="badge text-bg-primary">Admin</span>' : '';
    const actions = driver.tipo === 200
      ? `<button class="table-action" type="button" data-delete="driver" data-id="${esc(driver.id)}" aria-label="Excluir motorista ${esc(driver.nome)}">Excluir</button><button class="table-action" type="button" data-edit-driver="${esc(driver.id)}">Editar</button>`
      : '';

    return `
    <tr>
      <td><div class="driver-name">${esc(driver.nome)}${badge}</div><div class="driver-sub">${esc(formatPhone(driver.telefone) || 'Telefone não informado')} · ${esc(driver.email || 'E-mail não informado')}</div></td>
      <td>${esc(formatCpf(driver.cpf) || '—')}</td>
      <td>${esc(driver.cnh || 'Não informada')}</td>
      <td>${esc(driver.categoria || '—')}</td>
      <td>${esc(driver.validade_cnh ? formatDate(driver.validade_cnh) : '—')}</td>
      <td><span class="status-badge${driver.ativo ? '' : ' inactive'}">${driver.ativo ? 'Ativo' : 'Inativo'}</span></td>
      <td class="text-end">${actions}</td>
    </tr>`;
  }).join('');

  document.getElementById('driver-empty').classList.toggle('d-none', rows.length > 0);
  document.getElementById('driver-rows').closest('table').classList.toggle('d-none', rows.length === 0);
}

document.getElementById('driver-search').addEventListener('input', renderDrivers);
document.addEventListener('click', (event) => {
  if (event.target.closest('[data-action="new-driver"]')) openDriverForm();
  const edit = event.target.closest('[data-edit-driver]');
  if (edit) {
    const record = Frota.state.drivers.find((driver) => driver.id === edit.dataset.editDriver);
    if (record) openDriverForm(record);
  }
});

driverForm.addEventListener('submit', async (event) => {
  event.preventDefault();
  const id = driverForm.dataset.id;
  const data = Object.fromEntries(new FormData(driverForm).entries());
  data.cpf = data.cpf.replace(/\D/g, '');
  data.cnh = data.cnh.replace(/\D/g, '');
  data.categoria = data.categoria.toUpperCase().replace(/\s/g, '');
  data.telefone = data.telefone.replace(/\D/g, '');
  data.validade_cnh = data.validade_cnh || null;
  if (id) data.ativo = data.ativo === 'true';

  const errorBox = document.getElementById('driver-form-error');
  const submit = driverForm.querySelector('button[type="submit"]');
  errorBox.classList.add('d-none');
  submit.disabled = true;
  try {
    await api(`/api/motoristas${id ? `/${encodeURIComponent(id)}` : ''}`, {
      method: id ? 'PUT' : 'POST',
      body: JSON.stringify(data)
    });
    driverModal.hide();
    await loadDrivers();
  } catch (error) {
    errorBox.textContent = error.message;
    errorBox.classList.remove('d-none');
  } finally {
    submit.disabled = false;
  }
});

const frota = window.Frota;
frota.requireAuth()
  .then(() => loadDrivers())
  .catch((error) => frota.toast(error.message, true));
