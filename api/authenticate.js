const { authClient } = require('./clients');

function authenticate(req, res, next) {
  const token = (req.get('authorization') || '').replace(/^Bearer\s+/i, '');
  if (!token) return res.status(401).json({ error: 'Entre novamente para continuar.' });

  authClient.auth.getUser(token).then(({ data, error }) => {
    if (error || !data.user) return res.status(401).json({ error: 'Sessao invalida ou expirada.' });
    req.user = data.user;
    next();
  }).catch(next);
}

module.exports = authenticate;
