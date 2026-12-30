const express = require('express');
const { rateLimit } = require('express-rate-limit');

const { authenticate, exigirTipo } = require('./authenticate');
const authenticateAdmin = exigirTipo(100);

const { asyncRoute } = require('./helpers');
const auth = require('./routes/auth');
const health = require('./routes/health');
const monthlyReport = require('./routes/reports-monthly');
const vehicles = require('./routes/vehicles');
const fuel = require('./routes/fuel');
const maintenance = require('./routes/maintenance');
const drivers = require('./routes/drivers');
const motorista = require('./routes/nivel1/motorista');
const perfil = require('./routes/nivel1/perfil');

const router = express.Router();

router.get('/health', health);

router.post('/auth/login', rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 10,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  message: { error: 'Muitas tentativas de login. Tente novamente em 15 minutos.' }
}), asyncRoute(auth.login));

// -----------======== ROTAS PROTEGIDAS - MOTORISTAS ===========---------------
router.use(authenticate);
router.get('/auth/me', auth.currentUser);

// Rotas de perfil e motorista exigem autenticação e são registradas antes do bloqueio de admin.
router.get('/perfil', asyncRoute(perfil.show));
router.put('/perfil', asyncRoute(perfil.update));
router.put('/perfil/senha', rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 5,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  message: { error: 'Muitas tentativas de alteração de senha. Tente novamente em 15 minutos.' }
}), asyncRoute(perfil.changePassword));

router.get('/motorista/veiculos', asyncRoute(motorista.listVehicles));
router.get('/motorista/abastecimentos', asyncRoute(motorista.listFuel));
router.post('/motorista/abastecimentos', asyncRoute(motorista.createFuel));

//============================================================================
// --

// -----------======== ROTAS PROTEGIDAS - ADMINISTRADORES ===========---------------
router.use(authenticateAdmin);

// ======== VEÍCULOS ===========
router.get('/veiculos', asyncRoute(vehicles.list));
router.post('/veiculos', asyncRoute(vehicles.create));
router.put('/veiculos/:id', asyncRoute(vehicles.update));
router.delete('/veiculos/:id', asyncRoute(vehicles.remove));

// ======== RELATÓRIO ===========
router.get('/relatorios/mensal', asyncRoute(monthlyReport));

// ======== ABASTECIMENTO ===========
router.get('/abastecimentos', asyncRoute(fuel.list));
router.post('/abastecimentos', asyncRoute(fuel.create));
router.put('/abastecimentos/:id', asyncRoute(fuel.update));
router.delete('/abastecimentos/:id', asyncRoute(fuel.remove));

// ======== MANUTENÇÃO ===========
router.get('/tipos-manutencao', asyncRoute(maintenance.listTypes));
router.get('/manutencoes', asyncRoute(maintenance.list));
router.post('/manutencoes', asyncRoute(maintenance.create));
router.put('/manutencoes/:id', asyncRoute(maintenance.update));
router.delete('/manutencoes/:id', asyncRoute(maintenance.remove));

// ======== PERFIS ===========
router.get('/motoristas', asyncRoute(drivers.list));
router.post('/motoristas', asyncRoute(drivers.create));
router.put('/motoristas/:id', asyncRoute(drivers.update));
router.delete('/motoristas/:id', asyncRoute(drivers.remove));

//=======================================================================================

router.use((req, res) => res.status(404).json({ error: 'Rota da API nao encontrada.' }));

module.exports = router;
