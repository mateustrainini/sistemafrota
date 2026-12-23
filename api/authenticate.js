const { authClient } = require('./clients');

function authenticate(req, res, next) {
  const authorization = req.get('authorization') || '';
  const match = authorization.match(/^Bearer\s+(\S+)$/i);
  if (!match) return res.status(401).json({ error: 'Autorizacao Bearer obrigatoria.' });
  const token = match[1];

  authClient.auth.getUser(token).then(({ data, error }) => {
    if (error || !data.user) return res.status(401).json({ error: 'Sessao invalida ou expirada.' });
    req.user = data.user;
    next();
  }).catch(next);
}

module.exports = authenticate;
