const { db } = require('../clients');
const {
  fail,
  queryFilters,
  readFuel,
  resultOrThrow,
  uuid,
  validateMileage
} = require('../helpers');
const { calculateFuelConsumption } = require('../../lib/fleet-calculations');

async function list(req, res) {
  let query = db.from('abastecimentos').select('*').eq('user_id', req.user.id)
    .order('data', { ascending: true }).order('id', { ascending: true });
  query = queryFilters(req.query, query);
  const rows = resultOrThrow(await query);
  const vehicleIds = [...new Set(rows.map((row) => row.veiculo_id))];
  let allFuel = [];
  if (req.query.veiculo_id) {
    allFuel = resultOrThrow(await db.from('abastecimentos').select('id, data, km, litros, valor_total, tanque_cheio, criado_em')
      .eq('user_id', req.user.id).eq('veiculo_id', uuid(req.query.veiculo_id, 'Veiculo'))
      .order('data').order('criado_em'));
  } else if (vehicleIds.length) {
    allFuel = resultOrThrow(await db.from('abastecimentos').select('id, veiculo_id, data, km, litros, valor_total, tanque_cheio, criado_em')
      .eq('user_id', req.user.id).order('data').order('criado_em'));
  }
  const consumption = calculateFuelConsumption(allFuel);
  res.json(rows.map((row) => ({
    ...row,
    km_l: consumption.has(row.id) ? consumption.get(row.id).km_l : null
  })));
}

async function create(req, res) {
  const vehicleId = uuid(req.body.veiculo_id, 'Veiculo');
  const payload = readFuel(req.body);
  await validateMileage(req.user.id, vehicleId, payload.data, payload.km, 'abastecimentos');
  res.status(201).json(resultOrThrow(await db.from('abastecimentos')
    .insert({ ...payload, veiculo_id: vehicleId, user_id: req.user.id }).select().single()));
}

async function update(req, res) {
  const id = uuid(req.params.id, 'Abastecimento');
  const vehicleId = uuid(req.body.veiculo_id, 'Veiculo');
  const payload = readFuel(req.body);
  await validateMileage(req.user.id, vehicleId, payload.data, payload.km, 'abastecimentos', id);
  const updated = resultOrThrow(await db.from('abastecimentos').update({ ...payload, veiculo_id: vehicleId })
    .eq('id', id).eq('user_id', req.user.id).select().maybeSingle());
  if (!updated) fail(404, 'Abastecimento nao encontrado.');
  res.json(updated);
}

module.exports = { list, create, update };
