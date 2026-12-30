const form = document.getElementById('fuel-form');
const fields = form.elements;
const formError = document.getElementById('form-error');
const openButton = document.getElementById('new-fuel');
const fuelModal = document.getElementById('fuel-modal');
let history = [];

function greetingFor(hour) {
  if (hour >= 5 && hour < 12) return 'Bom dia';
  if (hour >= 12 && hour < 18) return 'Boa tarde';
  return 'Boa noite';
}

function decimal(value) {
  const clean = value.trim();
  if (!clean) return Number.NaN;
  return Number(clean.includes(',') ? clean.replace(/\./g, '').replace(',', '.') : clean);
}

function mileage(value) {
  const clean = value.trim();
  return /^\d{1,3}(\.\d{3})+$/.test(clean)
    ? Number(clean.replace(/\./g, ''))
    : decimal(clean);
}

function localToday() {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
}

function updateTotal() {
  const total = decimal(fields.litros.value) * decimal(fields.preco_litro.value);
  document.getElementById('total').textContent = Frota.money.format(Number.isFinite(total) ? total : 0);
}

function updateKmHint() {
  const last = history.find((row) => row.veiculo_id === fields.veiculo_id.value);
  document.getElementById('km-hint').textContent = last
    ? `Seu último registro neste veículo: ${Frota.quantity.format(Number(last.km))} km`
    : '';
}

function renderLastFuel() {
  const last = history[0];
  document.getElementById('last-fuel').textContent = last
    ? `${Frota.formatDate(last.data)}, ${last.veiculos && last.veiculos.placa ? last.veiculos.placa : 'veículo'}: ${Frota.quantity.format(Number(last.litros))} L, ${Frota.money.format(Number(last.valor_total))}`
    : 'Você ainda não registrou nenhum abastecimento.';
}

async function loadHistory() {
  history = await Frota.api('/api/motorista/abastecimentos');
  renderLastFuel();
}

openButton.addEventListener('click', () => {
  form.reset();
  formError.classList.add('d-none');
  fields.data.value = localToday();
  fields.data.max = fields.data.value;

  const lastVehicle = history[0] && history[0].veiculo_id;
  if ([...fields.veiculo_id.options].some((option) => option.value === lastVehicle)) {
    fields.veiculo_id.value = lastVehicle;
  }
  updateTotal();
  updateKmHint();
  bootstrap.Modal.getOrCreateInstance(fuelModal).show();
});

form.addEventListener('input', updateTotal);
fields.veiculo_id.addEventListener('change', updateKmHint);

form.addEventListener('submit', async (event) => {
  event.preventDefault();
  const button = form.querySelector('[type="submit"]');
  button.disabled = true;
  formError.classList.add('d-none');

  try {
    const km = mileage(fields.km.value);
    const litros = decimal(fields.litros.value);
    const preco = decimal(fields.preco_litro.value);
    if (![km, litros, preco].every(Number.isFinite)) {
      throw new Error('Informe valores numéricos válidos para km, litros e preço.');
    }

    await Frota.api('/api/motorista/abastecimentos', {
      method: 'POST',
      body: JSON.stringify({
        veiculo_id: fields.veiculo_id.value,
        data: fields.data.value,
        km,
        litros,
        preco_litro: preco,
        posto: fields.posto.value,
        tanque_cheio: fields.tanque_cheio.checked
      })
    });

    bootstrap.Modal.getOrCreateInstance(fuelModal).hide();
    Frota.toast('Abastecimento salvo.');
    try {
      await loadHistory();
    } catch (error) {
      Frota.toast(`Salvo, mas não foi possível atualizar o resumo: ${error.message}`, true);
    }
  } catch (error) {
    formError.textContent = error.message;
    formError.classList.remove('d-none');
  } finally {
    button.disabled = false;
  }
});

Frota.requireAuth(100, 200).then(async (user) => {
  try {
    const firstName = (user.nome || '').trim().split(/\s+/)[0];
    const salutation = greetingFor(new Date().getHours());
    document.getElementById('greeting').textContent = `${salutation}${firstName ? `, ${firstName}` : ''}!`;

    const [vehicles] = await Promise.all([
      Frota.api('/api/motorista/veiculos'),
      loadHistory()
    ]);
    fields.veiculo_id.innerHTML = vehicles.map((vehicle) => (
      `<option value="${Frota.esc(vehicle.id)}">${Frota.esc(`${vehicle.placa} - ${vehicle.marca} ${vehicle.modelo}`)}</option>`
    )).join('');
    openButton.disabled = vehicles.length === 0;
    updateKmHint();
    if (!vehicles.length) Frota.toast('Nenhum veículo ativo. Fale com o administrador.', true);
  } catch (error) {
    Frota.toast(error.message, true);
  } finally {
    document.body.classList.remove('driver-is-loading');
  }
}).catch((error) => {
  Frota.toast(error.message, true);
});
