const { db } = require('../clients');
const {
  fetchAllPages,
  latestReadingBefore,
  loadMonthlyConsumption,
  mapWithLimit,
  reportOptions,
  resultOrThrow
} = require('../helpers');
const { createMonthlyReport, monthEnd, monthStart } = require('../../lib/fleet-calculations');

module.exports = async function monthlyReport(req, res) {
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
};
