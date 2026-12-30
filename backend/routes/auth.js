const { authClient } = require('../clients');
const { fail, text, resultOrThrow } = require('../helpers');

const EMAIL_PATTERN = /^[^\s@]+@(?:[a-z0-9](?:[a-z0-9-]*[a-z0-9])?\.)+[a-z0-9](?:[a-z0-9-]*[a-z0-9])?$/i;

async function login(req, res) {
  const body = req.body || {};
  const email = text(body.email, 'E-mail', 254);

  if (!EMAIL_PATTERN.test(email)) {
    fail(400, 'Informe um e-mail válido.');
  }

  if (typeof body.password !== 'string' || !body.password.length || body.password.length > 128) {
    fail(400, 'Informe uma senha válida.');
  }

  const { data, error } = await authClient.auth.signInWithPassword({
    email,
    password: body.password
  });

  if (error) {
    if (['invalid_credentials', 'user_not_found'].includes(error.code)
      || /invalid login credentials/i.test(error.message || '')) {
      fail(401, 'E-mail ou senha incorretos.');
    }
    throw error;
  }
  
  if (!data || !data.session || !data.user) fail(401, 'E-mail ou senha incorretos.');

  const query = await db.from('perfis').select('tipo').eq('email', data.user.email).eq('ativo', true);
  const tipo = resultOrThrow(query);
  if (!tipo || tipo === null || tipo === '') fail(400, 'Erro ao identificar o perfil. Tente novamente mais tarde.');

  res.json({
    access_token: data.session.access_token,
    user: { id: data.user.id, email: data.user.email, tipo: tipo }
  });
}

function currentUser(req, res) {
  res.json({ id: req.user.id, email: req.user.email, tipo: req.user.tipo });
}

module.exports = { login, currentUser };
