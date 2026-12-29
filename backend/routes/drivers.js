const { authClient, db } = require('../clients');
const { fail, resultOrThrow, text, uuid, dateValue } = require('../helpers');

const DRIVER_PROFILE_TYPE = 200;
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function throwAuthError(error) {
  if (['email_exists', 'user_already_exists'].includes(error.code)) {
    fail(409, 'Já existe uma conta com este e-mail.');
  }
  if (error.code === 'weak_password') {
    fail(400, 'A senha não atende aos requisitos do servidor.');
  }
  const authError = new Error(error.message);
  authError.code = error.code;
  throw authError;
}

function normalizeCpf(value) {
  const cpf = String(value || '').replace(/\D/g, '');
  if (!/^\d{11}$/.test(cpf) || /^(\d)\1{10}$/.test(cpf)) {
    fail(400, 'Informe um CPF válido.');
  }
  let sum = 0;
  for (let i = 0; i < 9; i += 1) sum += Number(cpf[i]) * (10 - i);
  let digit = (sum * 10) % 11;
  if (digit === 10) digit = 0;
  if (digit !== Number(cpf[9])) fail(400, 'Informe um CPF válido.');
  sum = 0;
  for (let i = 0; i < 10; i += 1) sum += Number(cpf[i]) * (11 - i);
  digit = (sum * 10) % 11;
  if (digit === 10) digit = 0;
  if (digit !== Number(cpf[10])) fail(400, 'Informe um CPF válido.');
  return cpf;
}

function normalizeCnh(value) {
  const cnh = typeof value === 'string' ? value.replace(/\D/g, '') : '';
  if (cnh && !/^\d{11}$/.test(cnh)) fail(400, 'Informe uma CNH válida com 11 números.');
  return cnh;
}

function normalizeCategory(value) {
  const category = typeof value === 'string' ? value.toUpperCase().replace(/\s/g, '') : '';
  if (category && !/^[ABCDE]+(?:\+[ABCDE]+)?$/.test(category)) {
    fail(400, 'Categoria da CNH inválida.');
  }
  return category;
}

function readDriver(body) {
  const categoria = normalizeCategory(body.categoria);
  const validade = body.validade_cnh ? dateValue(body.validade_cnh) : null;
  const email = typeof body.email === 'string' ? body.email.trim().toLowerCase().slice(0, 160) : '';
  if (!email || !EMAIL_PATTERN.test(email)) {
    fail(400, 'Informe um e-mail válido.');
  }
  return {
    nome: text(body.nome, 'Nome', 160),
    email,
    tipo: DRIVER_PROFILE_TYPE,
    cpf: normalizeCpf(body.cpf),
    cnh: normalizeCnh(body.cnh),
    categoria,
    telefone: typeof body.telefone === 'string' ? body.telefone.replace(/\D/g, '').slice(0, 20) : '',
    validade_cnh: validade,
    ativo: body.ativo !== false
  };
}

function defaultDriverPassword() {
  const password = process.env.DRIVER_DEFAULT_PASSWORD;
  if (typeof password !== 'string' || password.length < 8 || password.length > 128) {
    fail(500, 'Configure DRIVER_DEFAULT_PASSWORD com uma senha entre 8 e 128 caracteres.');
  }
  return password;
}

async function list(req, res) {
  let query = db.from('perfis')
    .select('id, nome, email, cpf, cnh, categoria, telefone, validade_cnh, ativo')
    .eq('tipo', DRIVER_PROFILE_TYPE)
    .order('nome');
  if (req.query.busca) {
    const search = String(req.query.busca).replace(/[%_*]/g, '').trim();
    if (search) query = query.or(`nome.ilike.%${search}%,cpf.ilike.%${search}%`);
  }
  res.json(resultOrThrow(await query));
}

async function create(req, res) {
  const payload = readDriver(req.body);
  const password = defaultDriverPassword();
  const { data, error } = await authClient.auth.admin.createUser({
    email: payload.email,
    password,
    email_confirm: true,
    user_metadata: { nome: payload.nome }
  });
  if (error) throwAuthError(error);
  if (!data || !data.user) fail(500, 'O sistema não retornou o usuário criado.');

  try {
    const profile = resultOrThrow(await db.from('perfis')
      .update(payload)
      .eq('id', data.user.id)
      .select()
      .single());
    return res.status(201).json(profile);
  } catch (error) {
    const rollback = await authClient.auth.admin.deleteUser(data.user.id);
    if (rollback.error) {
      const rollbackError = new Error(
        `Não foi possível salvar o perfil e também falhou a remoção da conta criada: ${rollback.error.message}`
      );
      rollbackError.cause = error;
      throw rollbackError;
    }
    throw error;
  }
}

async function update(req, res) {
  const id = uuid(req.params.id, 'Motorista');
  const payload = readDriver(req.body);
  payload.ativo = req.body.ativo === true;
  const existing = resultOrThrow(await db.from('perfis').select('id')
    .eq('id', id).eq('tipo', DRIVER_PROFILE_TYPE).maybeSingle());
  if (!existing) fail(404, 'Motorista não encontrado.');

  const { data: currentUser, error: currentUserError } = await authClient.auth.admin.getUserById(id);
  if (currentUserError) throwAuthError(currentUserError);
  const previousEmail = currentUser && currentUser.user && currentUser.user.email;
  if (!previousEmail) fail(404, 'Conta do motorista não encontrada no Supabase.');

  if (previousEmail.toLowerCase() !== payload.email) {
    const { error } = await authClient.auth.admin.updateUserById(id, {
      email: payload.email,
      email_confirm: true
    });
    if (error) throwAuthError(error);
  }

  try {
    const profile = resultOrThrow(await db.from('perfis').update(payload)
      .eq('id', id).eq('tipo', DRIVER_PROFILE_TYPE).select().single());
    return res.json(profile);
  } catch (error) {
    if (previousEmail.toLowerCase() !== payload.email) {
      const rollback = await authClient.auth.admin.updateUserById(id, {
        email: previousEmail,
        email_confirm: true
      });
      if (rollback.error) {
        const rollbackError = new Error(
          `Não foi possível salvar o perfil e também falhou a restauração do e-mail da conta: ${rollback.error.message}`
        );
        rollbackError.cause = error;
        throw rollbackError;
      }
    }
    throw error;
  }
}

async function remove(req, res) {
  const id = uuid(req.params.id, 'Motorista');

  const existing = resultOrThrow(await db.from('perfis').select('id')
    .eq('id', id).eq('tipo', DRIVER_PROFILE_TYPE).maybeSingle());
  if (!existing) fail(404, 'Motorista não encontrado.');

  const { error } = await authClient.auth.admin.deleteUser(id);
  if (error) throwAuthError(error);
  res.status(204).end();
}

module.exports = { list, create, update, remove };
