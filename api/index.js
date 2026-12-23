const express = require('express');
const { rateLimit } = require('express-rate-limit');
const authenticate = require('./authenticate');
const { asyncRoute } = require('./helpers');
const auth = require('./routes/auth');
const health = require('./routes/health');
const monthlyReport = require('./routes/reports-monthly');
const vehicles = require('./routes/vehicles');
const fuel = require('./routes/fuel');
const maintenance = require('./routes/maintenance');

const router = express.Router();

router.post('/auth/login', rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 10,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  message: { error: 'Muitas tentativas de login. Tente novamente em 15 minutos.' }
}), asyncRoute(auth.login));
router.get('/auth/me', authenticate, auth.currentUser);
router.get('/health', health);

router.use((req, res, next) => {
  if (req.path.startsWith('/auth/')) return next();
  return authenticate(req, res, next);
});

// ======== VEÍCULOS ===========
router.get('/veiculos', asyncRoute(vehicles.list));
router.post('/veiculos', asyncRoute(vehicles.create));
router.put('/veiculos/:id', asyncRoute(vehicles.update));

// ======== RELATÓRIO ===========
router.get('/relatorios/mensal', asyncRoute(monthlyReport));

// ======== ABASTECIMENTO ===========
router.get('/abastecimentos', asyncRoute(fuel.list));
router.post('/abastecimentos', asyncRoute(fuel.create));
router.put('/abastecimentos/:id', asyncRoute(fuel.update));

// ======== MANUTENÇÃO ===========
router.get('/tipos-manutencao', asyncRoute(maintenance.listTypes));
router.get('/manutencoes', asyncRoute(maintenance.list));
router.post('/manutencoes', asyncRoute(maintenance.create));
router.put('/manutencoes/:id', asyncRoute(maintenance.update));

router.use((req, res) => res.status(404).json({ error: 'Rota da API nao encontrada.' }));

module.exports = router;
