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
    .eq('ativo', true).or(`user_id.is.null,user_id.eq.${req.user.id}`).order('nome')));
}

async function list(req, res) {
  let query = db.from('manutencoes')
    .select('*, tipo:tipos_manutencao(nome), veiculo:veiculos(placa, modelo)')
    .eq('user_id', req.user.id).order('data', { ascending: false });
  query = queryFilters(req.query, query);
  if (req.query.tipo_id) query = query.eq('tipo_id', number(req.query.tipo_id, 'Tipo', 1, true));
  res.json(resultOrThrow(await query));
}

async function create(req, res) {
  const vehicleId = uuid(req.body.veiculo_id, 'Veiculo');
  const payload = readMaintenance(req.body);
  await validateMaintenanceType(req.user.id, payload.tipo_id);
  await validateMileage(req.user.id, vehicleId, payload.data, payload.km, 'manutencoes');
  res.status(201).json(resultOrThrow(await db.from('manutencoes')
    .insert({ ...payload, veiculo_id: vehicleId, user_id: req.user.id }).select().single()));
}

async function update(req, res) {
  const id = uuid(req.params.id, 'Manutencao');
  const vehicleId = uuid(req.body.veiculo_id, 'Veiculo');
  const payload = readMaintenance(req.body);
  await validateMaintenanceType(req.user.id, payload.tipo_id);
  await validateMileage(req.user.id, vehicleId, payload.data, payload.km, 'manutencoes', id);
  const updated = resultOrThrow(await db.from('manutencoes').update({ ...payload, veiculo_id: vehicleId })
    .eq('id', id).eq('user_id', req.user.id).select().maybeSingle());
  if (!updated) fail(404, 'Manutencao nao encontrada.');
  res.json(updated);
}

module.exports = { listTypes, list, create, update };
