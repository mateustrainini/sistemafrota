const historyList = document.getElementById('fuel-history');
const historyLoading = document.getElementById('history-loading');
const historyError = document.getElementById('history-error');
const historyErrorMessage = document.getElementById('history-error-message');

function renderHistory(rows) {
  if (!rows.length) {
    historyList.innerHTML = `
      <div class="driver-empty-state">
        <strong>Nenhum abastecimento registrado</strong>
        <span>Seus próximos abastecimentos aparecerão aqui.</span>
      </div>`;
    return;
  }

  historyList.innerHTML = rows.map((row) => {
    const plate = row.veiculos && row.veiculos.placa ? row.veiculos.placa : 'Veículo';
    const fullTank = row.tanque_cheio
      ? '<span class="driver-record-badge">Tanque cheio</span>'
      : '';
    return `
      <article class="driver-record">
        <div class="driver-record-header">
          <div>
            <p class="driver-record-date">${Frota.esc(Frota.formatDate(row.data))}</p>
            <h2 class="driver-record-plate">${Frota.esc(plate)}</h2>
          </div>
          <strong class="driver-record-total">${Frota.esc(Frota.money.format(Number(row.valor_total)))}</strong>
        </div>
        <dl class="driver-record-details">
          <div><dt>Quilometragem</dt><dd>${Frota.esc(Frota.quantity.format(Number(row.km)))} km</dd></div>
          <div><dt>Litros</dt><dd>${Frota.esc(Frota.quantity.format(Number(row.litros)))} L</dd></div>
        </dl>
        ${fullTank}
      </article>`;
  }).join('');
}

async function loadHistory() {
  historyError.classList.add('d-none');
  historyLoading.classList.remove('d-none');
  historyList.innerHTML = '';
  try {
    const rows = await Frota.api('/api/motorista/abastecimentos');
    renderHistory(rows);
  } catch (error) {
    historyErrorMessage.textContent = error.message;
    historyError.classList.remove('d-none');
  } finally {
    historyLoading.classList.add('d-none');
  }
}

document.getElementById('history-retry').addEventListener('click', loadHistory);

Frota.requireAuth(200)
  .then(async () => {
    await loadHistory();
    document.body.classList.remove('driver-is-loading');
  })
  .catch((error) => {
    historyErrorMessage.textContent = error.message;
    historyError.classList.remove('d-none');
    historyLoading.classList.add('d-none');
  });
