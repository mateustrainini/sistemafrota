const { db, authClient } = require('./clients');
const { resultOrThrow } = require('./helpers');

async function authenticate(req, res, next) {
  try {
    const match = (req.get('authorization') || '').match(/^Bearer\s+(\S+)$/i);
    if (!match) return res.status(401).json({ error: 'Autorização Bearer obrigatória.' });

    const { data, error } = await authClient.auth.getUser(match[1]);
    if (error || !data.user) return res.status(401).json({ error: 'Sessão inválida ou expirada.' });

    const perfil = resultOrThrow(await db.from('perfis')
      .select('tipo, nome')
      .eq('id', data.user.id)
      .eq('ativo', true)
      .maybeSingle());
    if (!perfil) return res.status(403).json({ error: 'Usuário sem perfil ativo.' });

    req.user = { ...data.user, tipo: perfil.tipo, nome: perfil.nome };
    next();
  } catch (err) {
    next(err);
  }
}

function exigirTipo(...tipos) {
  return (req, res, next) => {
    if (!tipos.includes(req.user.tipo)) return res.status(403).json({ error: 'Acesso negado.' });
    next();
  };
}

module.exports = {authenticate, exigirTipo};
