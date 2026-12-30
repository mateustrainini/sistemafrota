const { db } = require('../../clients');
const { fail, readFuel, resultOrThrow, uuid, validateMileage } = require('../../helpers');

async function listVehicles(req, res) {
  res.json(resultOrThrow(await db.from('veiculos')
    .select('id, placa, marca, modelo')
    .eq('ativo', true)
    .order('placa')));
}

async function listFuel(req, res) {
  res.json(resultOrThrow(await db.from('abastecimentos')
    .select('id, veiculo_id, veiculos(placa), data, km, litros, preco_litro, valor_total, tanque_cheio, posto, observacao, criado_em')
    .eq('motorista_id', req.user.id)
    .order('data', { ascending: false })
    .order('criado_em', { ascending: false })
    .limit(50)));
}

async function createFuel(req, res) {
  const body = req.body || {};
  const vehicleId = uuid(body.veiculo_id, 'Veiculo');
  const payload = readFuel(body);

  const vehicle = resultOrThrow(await db.from('veiculos')
    .select('id')
    .eq('id', vehicleId)
    .eq('ativo', true)
    .maybeSingle());
  if (!vehicle) fail(400, 'Veiculo nao encontrado ou inativo.');

  await validateMileage(vehicleId, payload.data, payload.km, 'abastecimentos');

  res.status(201).json(resultOrThrow(await db.from('abastecimentos')
    .insert({
      ...payload,
      veiculo_id: vehicleId,
      motorista_id: req.user.id,
      user_id: req.user.id
    })
    .select()
    .single()));
}

module.exports = { listVehicles, listFuel, createFuel };
