const { authClient } = require('../clients');
const { fail, text } = require('../helpers');

async function login(req, res) {
  const email = text(req.body.email, 'E-mail', 254);
  if (typeof req.body.password !== 'string' || !req.body.password.length || req.body.password.length > 128) {
    fail(400, 'Informe uma senha valida.');
  }
  const { data, error } = await authClient.auth.signInWithPassword({
    email,
    password: req.body.password
  });
  if (error || !data.session) fail(401, 'E-mail ou senha incorretos.');
  res.json({
    access_token: data.session.access_token,
    user: { id: data.user.id, email: data.user.email }
  });
}

function currentUser(req, res) {
  res.json({ id: req.user.id, email: req.user.email });
}

module.exports = { login, currentUser };
