require('dotenv').config();

const path = require('path');
const express = require('express');
const helmet = require('helmet');
const { rateLimit } = require('express-rate-limit');
const { createClient } = require('@supabase/supabase-js');
const { calculateFuelConsumption, createMonthlyReport, monthEnd, monthStart } = require('./lib/fleet-calculations');

const requiredEnv = ['SUPABASE_URL', 'SUPABASE_ANON_KEY', 'SUPABASE_SERVICE_ROLE_KEY'];
const missingEnv = requiredEnv.filter((key) => !process.env[key]);
if (missingEnv.length) {
  throw new Error(`Variaveis obrigatorias ausentes no .env: ${missingEnv.join(', ')}`);
}

const supabaseUrl = process.env.SUPABASE_URL;
const authClient = createClient(supabaseUrl, process.env.SUPABASE_ANON_KEY, {
  auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false }
});
const db = createClient(supabaseUrl, process.env.SUPABASE_SERVICE_ROLE_KEY, {
  auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false }
});

const app = express();
app.disable('x-powered-by');
if (process.env.TRUST_PROXY_HOPS != null) {
  const proxyHops = Number(process.env.TRUST_PROXY_HOPS);
  if (!Number.isInteger(proxyHops) || proxyHops < 0) {
    throw new Error('TRUST_PROXY_HOPS deve ser um inteiro maior ou igual a zero.');
  }
  app.set('trust proxy', proxyHops);
}
app.use(helmet({
  contentSecurityPolicy: {
    directives: {
      defaultSrc: ["'self'"],
      scriptSrc: ["'self'", 'https://cdn.jsdelivr.net'],
      styleSrc: ["'self'", 'https://cdn.jsdelivr.net', 'https://fonts.googleapis.com'],
      fontSrc: ["'self'", 'https://fonts.gstatic.com', 'data:'],
      imgSrc: ["'self'", 'data:'],
      connectSrc: ["'self'"],
      objectSrc: ["'none'"],
      frameAncestors: ["'none'"],
      baseUri: ["'self'"],
      formAction: ["'self'"]
    }
  }
}));
app.use(express.json({ limit: '1mb' }));
app.use(express.static(path.join(__dirname, 'public')));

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

async function latestReadingBefore(userId, vehicleId, table, startDate) {
  return resultOrThrow(await db.from(table).select('data, km, criado_em')
    .eq('user_id', userId).eq('veiculo_id', vehicleId).lt('data', startDate)
    .order('data', { ascending: false }).order('criado_em', { ascending: false })
    .limit(1).maybeSingle());
}

async function loadMonthlyConsumption(userId, vehicle, month, endDate, trendStart, trendFuel) {
  const priorFull = resultOrThrow(await db.from('abastecimentos')
    .select('id, veiculo_id, data, km, litros, valor_total, tanque_cheio, criado_em')
    .eq('user_id', userId).eq('veiculo_id', vehicle.id).eq('tanque_cheio', true)
    .lt('data', `${month}-01`).order('data', { ascending: false })
    .order('criado_em', { ascending: false }).limit(1).maybeSingle());
  const firstDate = priorFull ? priorFull.data : `${month}-01`;
  let fills;
  if (firstDate >= trendStart) {
    fills = trendFuel.filter((row) => row.veiculo_id === vehicle.id && row.data >= firstDate);
  } else {
    fills = await fetchAllPages((from, to) => db.from('abastecimentos')
      .select('id, veiculo_id, data, km, litros, valor_total, tanque_cheio, criado_em')
      .eq('user_id', userId).eq('veiculo_id', vehicle.id)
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

async function validateMaintenanceType(userId, typeId) {
  const type = resultOrThrow(await db.from('tipos_manutencao').select('id')
    .eq('id', typeId).eq('ativo', true).or(`user_id.is.null,user_id.eq.${userId}`).maybeSingle());
  if (!type) fail(400, 'Tipo de manutencao invalido ou inativo.');
}

function authenticate(req, res, next) {
  const token = (req.get('authorization') || '').replace(/^Bearer\s+/i, '');
  if (!token) return res.status(401).json({ error: 'Entre novamente para continuar.' });

  authClient.auth.getUser(token).then(({ data, error }) => {
    if (error || !data.user) return res.status(401).json({ error: 'Sessao invalida ou expirada.' });
    req.user = data.user;
    next();
  }).catch(next);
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
  if (from) builder = builder.gte('data', from);
  if (to) builder = builder.lte('data', to);
  return builder;
}

async function validateVehicle(userId, vehicleId) {
  const row = resultOrThrow(await db.from('veiculos')
    .select('id, km_inicial').eq('id', vehicleId).eq('user_id', userId).maybeSingle());
  if (!row) fail(400, 'Veiculo nao encontrado ou sem acesso.');
  return row;
}

async function validateMileage(userId, vehicleId, date, km, table, recordId) {
  const vehicle = await validateVehicle(userId, vehicleId);
  if (km < Number(vehicle.km_inicial)) {
    fail(400, 'A quilometragem nao pode ser menor que a quilometragem inicial do veiculo.');
  }

  const fueling = resultOrThrow(await db.from('abastecimentos')
    .select('id, data, km').eq('user_id', userId).eq('veiculo_id', vehicleId));
  const maintenance = resultOrThrow(await db.from('manutencoes')
    .select('id, data, km').eq('user_id', userId).eq('veiculo_id', vehicleId));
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
    fail(400, 'Informe uma placa valida (ABC1234 ou ABC1D23).');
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

app.post('/api/auth/login', rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 10,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  message: { error: 'Muitas tentativas de login. Tente novamente em 15 minutos.' }
}), asyncRoute(async (req, res) => {
  const email = text(req.body.email, 'E-mail', 254);
  if (typeof req.body.password !== 'string' || !req.body.password.length || req.body.password.length > 128) {
    fail(400, 'Informe uma senha valida.');
  }
  const password = req.body.password;
  const { data, error } = await authClient.auth.signInWithPassword({ email, password });
  if (error || !data.session) fail(401, 'E-mail ou senha incorretos.');
  res.json({
    access_token: data.session.access_token,
    user: { id: data.user.id, email: data.user.email }
  });
}));

app.get('/api/auth/me', authenticate, (req, res) => {
  res.json({ id: req.user.id, email: req.user.email });
});

app.get('/api/health', (req, res) => res.json({ status: 'ok' }));

app.use('/api', (req, res, next) => {
  if (req.path.startsWith('/auth/')) return next();
  return authenticate(req, res, next);
});

app.get('/api/veiculos', asyncRoute(async (req, res) => {
  let query = db.from('veiculos').select('*').eq('user_id', req.user.id).order('placa');
  if (req.query.busca) query = query.ilike('placa', `%${String(req.query.busca).replace(/[%_*]/g, '')}%`);
  res.json(resultOrThrow(await query));
}));

app.get('/api/relatorios/mensal', asyncRoute(async (req, res) => {
  const { month, months } = reportOptions(req.query);
  const trendStart = `${monthStart(month, 1 - months)}-01`;
  const endDate = monthEnd(month);
  const vehicles = resultOrThrow(await db.from('veiculos')
    .select('id, placa, marca, modelo, km_inicial')
    .eq('user_id', req.user.id).order('placa'));

  const [fuel, maintenance] = await Promise.all([
    fetchAllPages((from, to) => db.from('abastecimentos')
      .select('id, veiculo_id, data, km, litros, valor_total, tanque_cheio, criado_em')
      .eq('user_id', req.user.id).gte('data', trendStart).lte('data', endDate)
      .order('data').order('criado_em').range(from, to)),
    fetchAllPages((from, to) => db.from('manutencoes')
      .select('id, veiculo_id, data, km, custo, criado_em')
      .eq('user_id', req.user.id).gte('data', trendStart).lte('data', endDate)
      .order('data').order('criado_em').range(from, to))
  ]);
  const baselines = {};
  await mapWithLimit(vehicles, 8, async (vehicle) => {
    const [fuelReading, maintenanceReading] = await Promise.all([
      latestReadingBefore(req.user.id, vehicle.id, 'abastecimentos', trendStart),
      latestReadingBefore(req.user.id, vehicle.id, 'manutencoes', trendStart)
    ]);
    const readings = [fuelReading, maintenanceReading].filter(Boolean)
      .sort((a, b) => a.data.localeCompare(b.data)
        || String(a.criado_em || '').localeCompare(String(b.criado_em || '')));
    baselines[vehicle.id] = readings[readings.length - 1] || { km: vehicle.km_inicial };
  });
  const consumptionValues = await mapWithLimit(vehicles, 8, (vehicle) => (
    loadMonthlyConsumption(req.user.id, vehicle, month, endDate, trendStart, fuel)
  ));
  const consumption = Object.fromEntries(vehicles.map((vehicle, index) => [vehicle.id, consumptionValues[index]]));

  res.json(createMonthlyReport({
    vehicles,
    fuel,
    maintenance,
    baselines,
    month,
    months,
    consumption
  }));
}));

app.post('/api/veiculos', asyncRoute(async (req, res) => {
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
}));

app.put('/api/veiculos/:id', asyncRoute(async (req, res) => {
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
    .eq('id', id).eq('user_id', req.user.id).maybeSingle());
  if (!existing) fail(404, 'Veiculo nao encontrado.');
  const fuelReadings = resultOrThrow(await db.from('abastecimentos').select('km')
    .eq('user_id', req.user.id).eq('veiculo_id', id));
  const maintenanceReadings = resultOrThrow(await db.from('manutencoes').select('km')
    .eq('user_id', req.user.id).eq('veiculo_id', id));
  if ([...fuelReadings, ...maintenanceReadings]
    .some((entry) => Number(entry.km) < payload.km_inicial)) {
    fail(400, 'A quilometragem inicial nao pode superar um lancamento ja registrado.');
  }
  res.json(resultOrThrow(await db.from('veiculos').update(payload)
    .eq('id', id).eq('user_id', req.user.id).select().single()));
}));

app.get('/api/abastecimentos', asyncRoute(async (req, res) => {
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
}));

app.post('/api/abastecimentos', asyncRoute(async (req, res) => {
  const veiculoId = uuid(req.body.veiculo_id, 'Veiculo');
  const payload = readFuel(req.body);
  await validateMileage(req.user.id, veiculoId, payload.data, payload.km, 'abastecimentos');
  res.status(201).json(resultOrThrow(await db.from('abastecimentos')
    .insert({ ...payload, veiculo_id: veiculoId, user_id: req.user.id }).select().single()));
}));

app.put('/api/abastecimentos/:id', asyncRoute(async (req, res) => {
  const id = uuid(req.params.id, 'Abastecimento');
  const veiculoId = uuid(req.body.veiculo_id, 'Veiculo');
  const payload = readFuel(req.body);
  await validateMileage(req.user.id, veiculoId, payload.data, payload.km, 'abastecimentos', id);
  const updated = resultOrThrow(await db.from('abastecimentos').update({ ...payload, veiculo_id: veiculoId })
    .eq('id', id).eq('user_id', req.user.id).select().maybeSingle());
  if (!updated) fail(404, 'Abastecimento nao encontrado.');
  res.json(updated);
}));

app.get('/api/tipos-manutencao', asyncRoute(async (req, res) => {
  res.json(resultOrThrow(await db.from('tipos_manutencao').select('id, nome')
    .eq('ativo', true).or(`user_id.is.null,user_id.eq.${req.user.id}`).order('nome')));
}));

app.get('/api/manutencoes', asyncRoute(async (req, res) => {
  let query = db.from('manutencoes')
    .select('*, tipo:tipos_manutencao(nome), veiculo:veiculos(placa, modelo)')
    .eq('user_id', req.user.id).order('data', { ascending: false });
  query = queryFilters(req.query, query);
  if (req.query.tipo_id) query = query.eq('tipo_id', number(req.query.tipo_id, 'Tipo', 1, true));
  res.json(resultOrThrow(await query));
}));

app.post('/api/manutencoes', asyncRoute(async (req, res) => {
  const veiculoId = uuid(req.body.veiculo_id, 'Veiculo');
  const payload = readMaintenance(req.body);
  await validateMaintenanceType(req.user.id, payload.tipo_id);
  await validateMileage(req.user.id, veiculoId, payload.data, payload.km, 'manutencoes');
  res.status(201).json(resultOrThrow(await db.from('manutencoes')
    .insert({ ...payload, veiculo_id: veiculoId, user_id: req.user.id }).select().single()));
}));

app.put('/api/manutencoes/:id', asyncRoute(async (req, res) => {
  const id = uuid(req.params.id, 'Manutencao');
  const veiculoId = uuid(req.body.veiculo_id, 'Veiculo');
  const payload = readMaintenance(req.body);
  await validateMaintenanceType(req.user.id, payload.tipo_id);
  await validateMileage(req.user.id, veiculoId, payload.data, payload.km, 'manutencoes', id);
  const updated = resultOrThrow(await db.from('manutencoes').update({ ...payload, veiculo_id: veiculoId })
    .eq('id', id).eq('user_id', req.user.id).select().maybeSingle());
  if (!updated) fail(404, 'Manutencao nao encontrada.');
  res.json(updated);
}));

app.use('/api', (req, res) => res.status(404).json({ error: 'Rota da API nao encontrada.' }));
app.use((error, req, res, next) => {
  if (res.headersSent) return next(error);
  if (error.code === '23505') return res.status(409).json({ error: 'Ja existe um registro com esses dados.' });
  if (error.code === '23503') return res.status(400).json({ error: 'O veiculo ou tipo informado nao existe.' });
  const status = error.status || 500;
  if (status >= 500) console.error(error);
  return res.status(status).json({
    error: status >= 500 ? 'Erro interno ao processar a solicitacao.' : error.message
  });
});

const port = Number(process.env.PORT) || 3000;
app.listen(port, () => console.log(`Sistema de frota disponivel em http://localhost:${port}`));
