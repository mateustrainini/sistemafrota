const { db } = require('./clients');
const { calculateFuelConsumption } = require('../lib/fleet-calculations');

function asyncRoute(handler) {
  return (req, res, next) => Promise.resolve(handler(req, res, next)).catch(next);
}

function fail(status, message) {
  const error = new Error(message);
  error.status = status;
  throw error;
}

function resultOrThrow(result) {
  if (result.error) {
    const error = new Error(result.error.message);
    error.code = result.error.code;
    throw error;
  }
  return result.data;
}

async function fetchAllPages(buildQuery) {
  const pageSize = 1000;
  const rows = [];
  for (let from = 0; ; from += pageSize) {
    const page = resultOrThrow(await buildQuery(from, from + pageSize - 1));
    rows.push(...page);
    if (page.length < pageSize) return rows;
  }
}

async function mapWithLimit(items, concurrency, callback) {
  const result = new Array(items.length);
  let nextIndex = 0;
  const workers = Array.from({ length: Math.min(concurrency, items.length) }, async () => {
    while (nextIndex < items.length) {
      const index = nextIndex++;
      result[index] = await callback(items[index], index);
    }
  });
  await Promise.all(workers);
  return result;
}

function parseReportMonth(value) {
  if (typeof value !== 'string' || !/^\d{4}-(0[1-9]|1[0-2])$/.test(value)) {
    fail(400, 'Informe o mes no formato AAAA-MM.');
  }
  dateValue(`${value}-01`);
  return value;
}

function reportOptions(query) {
  const currentMonth = new Date().toISOString().slice(0, 7);
  const month = query.mes ? parseReportMonth(query.mes) : currentMonth;
  const months = query.meses == null ? 6 : Number(query.meses);
  if (![6, 12].includes(months)) fail(400, 'O periodo do grafico deve ser de 6 ou 12 meses.');
  return { month, months };
}

async function latestReadingBefore(vehicleId, table, startDate) {
  return resultOrThrow(await db.from(table).select('data, km, criado_em')
    .eq('veiculo_id', vehicleId).lt('data', startDate)
    .order('data', { ascending: false }).order('criado_em', { ascending: false })
    .limit(1).maybeSingle());
}

async function loadMonthlyConsumption(vehicle, month, endDate, trendStart, trendFuel) {
  const priorFull = resultOrThrow(await db.from('abastecimentos')
    .select('id, veiculo_id, data, km, litros, valor_total, tanque_cheio, criado_em')
    .eq('veiculo_id', vehicle.id).eq('tanque_cheio', true)
    .lt('data', `${month}-01`).order('data', { ascending: false })
    .order('criado_em', { ascending: false }).limit(1).maybeSingle());
  const firstDate = priorFull ? priorFull.data : `${month}-01`;
  let fills;
  if (firstDate >= trendStart) {
    fills = trendFuel.filter((row) => row.veiculo_id === vehicle.id && row.data >= firstDate);
  } else {
    fills = await fetchAllPages((from, to) => db.from('abastecimentos')
      .select('id, veiculo_id, data, km, litros, valor_total, tanque_cheio, criado_em')
      .eq('veiculo_id', vehicle.id)
      .gte('data', firstDate).lte('data', endDate)
      .order('data').order('criado_em').range(from, to));
  }
  const intervals = calculateFuelConsumption(fills);
  const completedThisMonth = fills
    .filter((row) => row.data.startsWith(`${month}-`) && intervals.has(row.id))
    .map((row) => intervals.get(row.id));
  const liters = completedThisMonth.reduce((total, interval) => total + interval.litros, 0);
  const distance = completedThisMonth.reduce((total, interval) => total + interval.km_rodado, 0);
  return {
    km_l: liters > 0 ? distance / liters : null,
    intervals: completedThisMonth
  };
}

async function validateMaintenanceType(typeId) {
  const type = resultOrThrow(await db.from('tipos_manutencao').select('id')
    .eq('id', typeId).eq('ativo', true).maybeSingle());
  if (!type) fail(400, 'Tipo de manutencao invalido ou inativo.');
}

function text(value, label, max = 160) {
  if (typeof value !== 'string' || !value.trim() || value.trim().length > max) {
    fail(400, `${label} e obrigatorio (ate ${max} caracteres).`);
  }
  return value.trim();
}

function number(value, label, min = 0, exclusive = false) {
  if (value == null || (typeof value === 'string' && !value.trim())
    || !['string', 'number'].includes(typeof value)) {
    fail(400, `${label} deve ser um numero valido.`);
  }
  const parsed = Number(value);
  if (!Number.isFinite(parsed) || (exclusive ? parsed <= min : parsed < min)) {
    fail(400, `${label} deve ser ${exclusive ? 'maior que' : 'maior ou igual a'} ${min}.`);
  }
  return parsed;
}

function integer(value, label, min, max) {
  const parsed = number(value, label, min);
  if (!Number.isInteger(parsed) || (max != null && parsed > max)) {
    fail(400, `${label} deve ser um numero inteiro entre ${min} e ${max || 'o limite permitido'}.`);
  }
  return parsed;
}

function dateValue(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    fail(400, 'Informe uma data valida.');
  }
  const parsed = new Date(`${value}T00:00:00Z`);
  if (Number.isNaN(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== value) {
    fail(400, 'Informe uma data valida.');
  }
  return value;
}

function uuid(value, label) {
  if (typeof value !== 'string' || !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value)) {
    fail(400, `${label} invalido.`);
  }
  return value;
}

function queryFilters(query, builder) {
  const from = query.de ? dateValue(query.de) : null;
  const to = query.ate ? dateValue(query.ate) : null;
  if (from && to && from > to) fail(400, 'A data inicial deve ser anterior a data final.');
  if (query.veiculo_id) builder = builder.eq('veiculo_id', uuid(query.veiculo_id, 'Veiculo'));
  if (query.motorista_id) builder = builder.eq('motorista_id', uuid(query.motorista_id, 'Motorista'));
  if (from) builder = builder.gte('data', from);
  if (to) builder = builder.lte('data', to);
  return builder;
}

async function validateVehicle(vehicleId) {
  const row = resultOrThrow(await db.from('veiculos')
    .select('id, km_inicial').eq('id', vehicleId).maybeSingle());
  if (!row) fail(400, 'Veiculo nao encontrado.');
  return row;
}

async function validateDriver(driverId) {
  const row = resultOrThrow(await db.from('perfis')
    .select('id, nome, tipo').eq('id', driverId).eq('tipo', 200).maybeSingle());
  if (!row) fail(400, 'Motorista nao encontrado.');
  return row;
}

async function validateMileage(vehicleId, date, km, table, recordId) {
  const vehicle = await validateVehicle(vehicleId);
  if (km < Number(vehicle.km_inicial)) {
    fail(400, 'A quilometragem nao pode ser menor que a quilometragem inicial do veiculo.');
  }

  const fueling = resultOrThrow(await db.from('abastecimentos')
    .select('id, data, km').eq('veiculo_id', vehicleId));
  const maintenance = resultOrThrow(await db.from('manutencoes')
    .select('id, data, km').eq('veiculo_id', vehicleId));
  const activity = [...fueling, ...maintenance]
    .filter((entry) => !(table === 'abastecimentos' && entry.id === recordId)
      && !(table === 'manutencoes' && entry.id === recordId));
  const earlierRows = activity.filter((entry) => entry.data < date);
  const laterRows = activity.filter((entry) => entry.data > date);
  const earlierDate = earlierRows.reduce((latest, entry) => entry.data > latest ? entry.data : latest, '');
  const laterDate = laterRows.reduce((earliest, entry) => !earliest || entry.data < earliest ? entry.data : earliest, '');
  const earlierKm = earlierRows.filter((entry) => entry.data === earlierDate)
    .reduce((highest, entry) => Math.max(highest, Number(entry.km)), -Infinity);
  const laterKm = laterRows.filter((entry) => entry.data === laterDate)
    .reduce((lowest, entry) => Math.min(lowest, Number(entry.km)), Infinity);

  if (earlierDate && km < earlierKm) {
    fail(400, `A quilometragem deve ser pelo menos ${earlierKm} km, registrada em ${earlierDate}.`);
  }
  if (laterDate && km > laterKm) {
    fail(400, `A quilometragem deve ser no maximo ${laterKm} km, registrada em ${laterDate}.`);
  }
}

function normalizePlate(value) {
  const plate = String(value || '').toUpperCase().replace(/[\s-]/g, '');
  if (!/^[A-Z]{3}\d{4}$|^[A-Z]{3}\d[A-Z]\d{2}$/.test(plate)) {
    fail(400, 'Informe uma placa válida (ABC1234 ou ABC1D23).');
  }
  return plate;
}

function readFuel(body) {
  const liters = number(body.litros, 'Litros', 0, true);
  const price = number(body.preco_litro, 'Preco por litro', 0, true);
  const suppliedTotal = body.valor_total === '' || body.valor_total == null
    ? liters * price : number(body.valor_total, 'Valor total', 0, true);
  const total = Math.round(suppliedTotal * 100) / 100;
  if (total <= 0) fail(400, 'Valor total deve ser de pelo menos R$ 0,01.');
  return {
    data: dateValue(body.data),
    km: number(body.km, 'Quilometragem'),
    litros: liters,
    preco_litro: price,
    valor_total: total,
    tanque_cheio: body.tanque_cheio === true,
    posto: typeof body.posto === 'string' ? body.posto.trim().slice(0, 160) : '',
    observacao: typeof body.observacao === 'string' ? body.observacao.trim().slice(0, 1000) : ''
  };
}

function readMaintenance(body) {
  return {
    data: dateValue(body.data),
    km: number(body.km, 'Quilometragem'),
    tipo_id: integer(body.tipo_id, 'Tipo de manutencao', 1),
    local: typeof body.local === 'string' ? body.local.trim().slice(0, 160) : '',
    custo: number(body.custo, 'Custo'),
    descricao: text(body.descricao, 'Descricao', 1000)
  };
}

module.exports = {
  asyncRoute,
  fail,
  resultOrThrow,
  fetchAllPages,
  mapWithLimit,
  reportOptions,
  latestReadingBefore,
  loadMonthlyConsumption,
  validateMaintenanceType,
  text,
  number,
  integer,
  dateValue,
  uuid,
  queryFilters,
  validateMileage,
  validateDriver,
  normalizePlate,
  readFuel,
  readMaintenance
};
