const test = require('node:test');
const assert = require('node:assert/strict');
const {
  calculateFuelConsumption,
  createMonthlyReport,
  monthEnd,
  monthStart
} = require('../lib/fleet-calculations');

test('consumption is calculated from one full tank to the next', () => {
  const intervals = calculateFuelConsumption([
    { id: 'full-1', veiculo_id: 'truck', data: '2026-01-01', km: 10000, litros: 50, valor_total: 250, tanque_cheio: true },
    { id: 'partial', veiculo_id: 'truck', data: '2026-01-05', km: 10400, litros: 80, valor_total: 400, tanque_cheio: false },
    { id: 'full-2', veiculo_id: 'truck', data: '2026-01-10', km: 10800, litros: 120, valor_total: 600, tanque_cheio: true }
  ]);

  assert.equal(intervals.get('full-1'), undefined);
  assert.equal(intervals.get('full-2').km_l, 4);
  assert.equal(intervals.get('full-2').km_rodado, 800);
  assert.equal(intervals.get('full-2').litros, 200);
  assert.equal(intervals.get('full-2').valor_total, 1000);
  assert.equal(intervals.get('full-2').dias, 9);
});

test('monthly report uses the previous odometer reading and excludes vehicles without entries from rankings', () => {
  const report = createMonthlyReport({
    month: '2026-03',
    months: 6,
    vehicles: [
      { id: 'a', placa: 'AAA1111', marca: 'Volvo', modelo: 'FH', km_inicial: 500 },
      { id: 'b', placa: 'BBB2222', marca: 'Ford', modelo: 'Cargo', km_inicial: 1000 },
      { id: 'c', placa: 'CCC3333', marca: 'VW', modelo: 'Delivery', km_inicial: 0 }
    ],
    fuel: [
      { id: 'fuel-prev', veiculo_id: 'a', data: '2026-02-20', km: 900, litros: 20, valor_total: 100 },
      { id: 'fuel-current', veiculo_id: 'a', data: '2026-03-10', km: 1300, litros: 80, valor_total: 400 },
      { id: 'fuel-b', veiculo_id: 'b', data: '2026-03-12', km: 1500, litros: 50, valor_total: 300 }
    ],
    maintenance: [
      { id: 'service-current', veiculo_id: 'a', data: '2026-03-15', km: 1250, custo: 200 }
    ],
    baselines: { a: { data: '2026-01-20', km: 800 }, b: { data: '2026-02-01', km: 1200 } },
    consumption: {
      a: {
        km_l: 4,
        intervals: [{ data_inicio: '2026-02-01', data_fim: '2026-03-10', dias: 37, km_rodado: 400, litros: 100, valor_total: 500, km_l: 4 }]
      }
    }
  });

  assert.equal(report.current.fuel_cost, 700);
  assert.equal(report.current.maintenance_cost, 200);
  assert.equal(report.current.total_cost, 900);
  assert.equal(report.current.km_rodado, 700);
  assert.equal(report.current.litros, 130);
  assert.equal(report.current.cost_per_km, 900 / 700);
  assert.equal(report.vehicles.length, 2);
  assert.equal(report.vehicles[0].consumption_km_l, 4);
  assert.equal(report.vehicles[0].consumption_intervals.length, 1);
  assert.equal(report.rankings.total_cost.highest.vehicle_id, 'a');
  assert.equal(report.rankings.total_cost.lowest.vehicle_id, 'b');
  assert.deepEqual(report.rankings.total_cost.ordered.map((vehicle) => vehicle.vehicle_id), ['a', 'b']);
});

test('monthly report keeps zero-kilometre cost per kilometre empty and includes calendar month boundaries', () => {
  const report = createMonthlyReport({
    month: '2026-01',
    months: 6,
    vehicles: [{ id: 'a', placa: 'AAA1111', marca: 'Volvo', modelo: 'FH', km_inicial: 100 }],
    fuel: [{ id: 'fuel', veiculo_id: 'a', data: '2026-01-04', km: 100, litros: 10, valor_total: 40 }],
    maintenance: [],
    baselines: {},
    consumption: {}
  });

  assert.equal(report.current.cost_per_km, null);
  assert.equal(report.trend[0].month, '2025-08');
  assert.equal(report.trend.at(-1).month, '2026-01');
  assert.equal(monthStart('2026-01', -1), '2025-12');
  assert.equal(monthEnd('2026-02'), '2026-02-28');
});
