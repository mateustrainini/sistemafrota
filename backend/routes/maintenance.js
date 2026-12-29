const { db } = require('../clients');
const {
  fail,
  number,
  queryFilters,
  readMaintenance,
  resultOrThrow,
  uuid,
  validateMaintenanceType,
  validateMileage
} = require('../helpers');

async function listTypes(req, res) {
  res.json(resultOrThrow(await db.from('tipos_manutencao').select('id, nome')
    .eq('ativo', true).order('nome')));
}

async function list(req, res) {
  let query = db.from('manutencoes')
    .select('*, tipo:tipos_manutencao(nome), veiculo:veiculos(placa, modelo)')
    .order('data', { ascending: false });
  query = queryFilters(req.query, query);
  if (req.query.tipo_id) query = query.eq('tipo_id', number(req.query.tipo_id, 'Tipo', 1, true));
  res.json(resultOrThrow(await query));
}

async function create(req, res) {
  const vehicleId = uuid(req.body.veiculo_id, 'Veiculo');
  const payload = readMaintenance(req.body);
  await validateMaintenanceType(payload.tipo_id);
  await validateMileage(vehicleId, payload.data, payload.km, 'manutencoes');
  res.status(201).json(resultOrThrow(await db.from('manutencoes')
    .insert({ ...payload, veiculo_id: vehicleId, user_id: req.user.id }).select().single()));
}

async function update(req, res) {
  const id = uuid(req.params.id, 'Manutencao');
  const vehicleId = uuid(req.body.veiculo_id, 'Veiculo');
  const payload = readMaintenance(req.body);
  await validateMaintenanceType(payload.tipo_id);
  await validateMileage(vehicleId, payload.data, payload.km, 'manutencoes', id);
  const updated = resultOrThrow(await db.from('manutencoes').update({ ...payload, veiculo_id: vehicleId })
    .eq('id', id).select().maybeSingle());
  if (!updated) fail(404, 'Manutenção nao encontrada.');
  res.json(updated);
}

async function remove(req, res) {
  const id = uuid(req.params.id, 'Manutencao');

  const deleted = resultOrThrow(await db.from('manutencoes')
    .delete()
    .eq('id', id)
    .select('id')
    .maybeSingle());

  if (!deleted) fail(404, 'Registro de manutenção não encontrado.');

  res.status(204).end();
}

module.exports = { listTypes, list, create, update, remove };
