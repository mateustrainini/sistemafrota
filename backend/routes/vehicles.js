const { db } = require('../clients');
const {
  fail,
  integer,
  normalizePlate,
  number,
  resultOrThrow,
  text,
  uuid
} = require('../helpers');

async function list(req, res) {
  let query = db.from('veiculos').select('*').order('placa');
  if (req.query.busca) query = query.ilike('placa', `%${String(req.query.busca).replace(/[%_*]/g, '')}%`);
  res.json(resultOrThrow(await query));
}

async function create(req, res) {
  const payload = {
    user_id: req.user.id,
    placa: normalizePlate(req.body.placa),
    tipo: req.body.tipo,
    marca: text(req.body.marca, 'Marca'),
    modelo: text(req.body.modelo, 'Modelo'),
    ano: req.body.ano == null || req.body.ano === ''
      ? null : integer(req.body.ano, 'Ano', 1900, 2100),
    combustivel: text(req.body.combustivel, 'Combustivel', 60),
    km_inicial: number(req.body.km_inicial, 'Quilometragem inicial'),
    ativo: req.body.ativo !== false
  };
  if (!['caminhao', 'carro', 'utilitario'].includes(payload.tipo)) fail(400, 'Tipo de veiculo invalido.');
  res.status(201).json(resultOrThrow(await db.from('veiculos').insert(payload).select().single()));
}

async function update(req, res) {
  const id = uuid(req.params.id, 'Veiculo');
  const payload = {
    placa: normalizePlate(req.body.placa),
    tipo: req.body.tipo,
    marca: text(req.body.marca, 'Marca'),
    modelo: text(req.body.modelo, 'Modelo'),
    ano: req.body.ano == null || req.body.ano === ''
      ? null : integer(req.body.ano, 'Ano', 1900, 2100),
    combustivel: text(req.body.combustivel, 'Combustivel', 60),
    km_inicial: number(req.body.km_inicial, 'Quilometragem inicial'),
    ativo: req.body.ativo === true
  };
  if (!['caminhao', 'carro', 'utilitario'].includes(payload.tipo)) fail(400, 'Tipo de veiculo invalido.');
  const existing = resultOrThrow(await db.from('veiculos').select('id')
    .eq('id', id).maybeSingle());
  if (!existing) fail(404, 'Veiculo nao encontrado.');
  const fuelReadings = resultOrThrow(await db.from('abastecimentos').select('km')
    .eq('veiculo_id', id));
  const maintenanceReadings = resultOrThrow(await db.from('manutencoes').select('km')
    .eq('veiculo_id', id));
  if ([...fuelReadings, ...maintenanceReadings]
    .some((entry) => Number(entry.km) < payload.km_inicial)) {
    fail(400, 'A quilometragem inicial nao pode superar um lancamento ja registrado.');
  }
  res.json(resultOrThrow(await db.from('veiculos').update(payload)
    .eq('id', id).select().single()));
}

async function remove(req, res) {
  const id = uuid(req.params.id, 'Veiculo');

  const deleted = resultOrThrow(await db.from('veiculos')
    .delete()
    .eq('id', id)
    .select('id')
    .maybeSingle());

  if (!deleted) fail(404, 'Veículo não encontrado.');

  res.status(204).end();
}

module.exports = { list, create, update, remove };
