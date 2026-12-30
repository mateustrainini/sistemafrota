require('dotenv').config();

const path = require('path');
const express = require('express');
const helmet = require('helmet');
const api = require('./backend');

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
app.use('/views', express.static(path.join(__dirname, 'views')));
app.use(express.static(path.join(__dirname, 'views', 'admin')));
app.use(express.static(path.join(__dirname, 'views', 'public')));
app.use('/motorista', express.static(path.join(__dirname, 'views', 'motorista')));
app.use('/logo', express.static(path.join(__dirname, 'views', 'logo')));
app.use('/api', api);

app.use((error, req, res, next) => {
  if (res.headersSent) return next(error);
  if (error.code === '23505') return res.status(409).json({ error: 'Já existe um registro com esses dados.' });
  if (error.code === '23503') return res.status(400).json({ error: 'O veículo ou tipo informado não existe.' });
  const status = error.status || 500;
  if (status >= 500) console.error(error);
  return res.status(status).json({
    error: status >= 500 ? 'Erro interno ao processar a solicitação.' : error.message
  });
});

const port = Number(process.env.PORT) || 3000;
if (require.main === module) {
  app.listen(port, () => console.log(`Sistema de frota disponivel em http://localhost:${port}`));
}

module.exports = app;