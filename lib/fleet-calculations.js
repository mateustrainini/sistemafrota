function monthStart(month, offset = 0) {
  const [year, value] = month.split('-').map(Number);
  return new Date(Date.UTC(year, value - 1 + offset, 1)).toISOString().slice(0, 7);
}

function monthEnd(month) {
  const [year, value] = month.split('-').map(Number);
  return new Date(Date.UTC(year, value, 0)).toISOString().slice(0, 10);
}

function compareActivity(a, b) {
  return a.data.localeCompare(b.data)
    || String(a.criado_em || '').localeCompare(String(b.criado_em || ''))
    || String(a.id || '').localeCompare(String(b.id || ''));
}

function calculateFuelConsumption(records) {
  const sorted = records.slice().sort(compareActivity);
  const previousFull = new Map();
  const litersSinceFull = new Map();
  const costSinceFull = new Map();
  const intervals = new Map();

  for (const record of sorted) {
    const vehicleId = record.veiculo_id;
    litersSinceFull.set(vehicleId, (litersSinceFull.get(vehicleId) || 0) + Number(record.litros));
    costSinceFull.set(vehicleId, (costSinceFull.get(vehicleId) || 0) + Number(record.valor_total || 0));
    if (!record.tanque_cheio) continue;

    const previous = previousFull.get(vehicleId);
    const liters = litersSinceFull.get(vehicleId);
    const distance = previous ? Number(record.km) - Number(previous.km) : 0;
    if (previous && distance >= 0 && liters > 0) {
      intervals.set(record.id, {
        km_l: distance / liters,
        km_rodado: distance,
        litros: liters,
        valor_total: costSinceFull.get(vehicleId),
        data_inicio: previous.data,
        data_fim: record.data,
        dias: (Date.parse(`${record.data}T00:00:00Z`) - Date.parse(`${previous.data}T00:00:00Z`)) / 86400000
      });
    }
    previousFull.set(vehicleId, record);
    litersSinceFull.set(vehicleId, 0);
    costSinceFull.set(vehicleId, 0);
  }

  return intervals;
}

function sum(rows, field) {
  return rows.reduce((total, row) => total + Number(row[field] || 0), 0);
}

function compareReportVehicle(a, b, field, direction) {
  return (Number(a[field] || 0) - Number(b[field] || 0)) * direction
    || a.placa.localeCompare(b.placa);
}

function createMonthlyReport({ vehicles, fuel, maintenance, baselines, month, months, consumption }) {
  const activity = [...fuel, ...maintenance].sort(compareActivity);
  const summarize = (targetMonth) => {
    const start = `${targetMonth}-01`;
    const monthActivity = activity.filter((row) => row.data.startsWith(`${targetMonth}-`));
    const vehiclesForMonth = vehicles.map((vehicle) => {
      const currentFuel = fuel.filter((row) => row.veiculo_id === vehicle.id && row.data.startsWith(`${targetMonth}-`));
      const currentMaintenance = maintenance.filter((row) => row.veiculo_id === vehicle.id && row.data.startsWith(`${targetMonth}-`));
      const readingsBefore = activity.filter((row) => row.veiculo_id === vehicle.id && row.data < start);
      const previousReading = readingsBefore.length
        ? readingsBefore[readingsBefore.length - 1]
        : baselines[vehicle.id];
      const currentReadings = monthActivity.filter((row) => row.veiculo_id === vehicle.id);
      const kms = currentReadings.map((row) => Number(row.km));
      // sem leitura anterior e com km inicial 0, parte da menor leitura do mês
      const startKm = Number(previousReading?.km || vehicle.km_inicial) || Math.min(...kms);
      const kmRodado = kms.length ? Math.max(...kms) - startKm : 0;
      const fuelCost = sum(currentFuel, 'valor_total');
      const maintenanceCost = sum(currentMaintenance, 'custo');
      const totalCost = fuelCost + maintenanceCost;

      return {
        vehicle_id: vehicle.id,
        placa: vehicle.placa,
        modelo: `${vehicle.marca} ${vehicle.modelo}`,
        km_rodado: Math.max(0, kmRodado),
        litros: sum(currentFuel, 'litros'),
        fuel_cost: fuelCost,
        maintenance_cost: maintenanceCost,
        total_cost: totalCost,
        cost_per_km: kmRodado > 0
          ? sum(vehiclesForMonth.filter((vehicle) => vehicle.km_rodado > 0), 'total_cost') / kmRodado
          : null,
        consumption_km_l: consumption[vehicle.id] ? consumption[vehicle.id].km_l : null,
        consumption_intervals: consumption[vehicle.id] ? consumption[vehicle.id].intervals : [],
        has_entries: currentFuel.length > 0 || currentMaintenance.length > 0
      };
    });

    const entries = vehiclesForMonth.filter((vehicle) => vehicle.has_entries);
    const fuelCost = sum(vehiclesForMonth, 'fuel_cost');
    const maintenanceCost = sum(vehiclesForMonth, 'maintenance_cost');
    const totalCost = fuelCost + maintenanceCost;
    const kmRodado = sum(vehiclesForMonth, 'km_rodado');

    return {
      fuel_cost: fuelCost,
      maintenance_cost: maintenanceCost,
      total_cost: totalCost,
      litros: sum(vehiclesForMonth, 'litros'),
      km_rodado: kmRodado,
      cost_per_km: kmRodado > 0 ? totalCost / kmRodado : null,
      vehicles: vehiclesForMonth,
      entries
    };
  };

  const current = summarize(month);
  const previousMonth = monthStart(month, -1);
  const previous = summarize(previousMonth);
  const trend = Array.from({ length: months }, (_, index) => monthStart(month, index - months + 1))
    .map((targetMonth) => {
      const summary = summarize(targetMonth);
      return {
        month: targetMonth,
        fuel_cost: summary.fuel_cost,
        maintenance_cost: summary.maintenance_cost,
        total_cost: summary.total_cost
      };
    });

  const totalRanking = current.entries.slice().sort((a, b) => compareReportVehicle(a, b, 'total_cost', -1));
  const costPerKmRanking = current.entries.filter((vehicle) => vehicle.cost_per_km != null)
    .sort((a, b) => compareReportVehicle(a, b, 'cost_per_km', -1));

  return {
    month,
    previous_month: previousMonth,
    months,
    current: { ...current, vehicles: undefined, entries: undefined },
    previous: { ...previous, vehicles: undefined, entries: undefined },
    trend,
    vehicles: current.entries.map(({ has_entries, ...vehicle }) => vehicle),
    rankings: {
      total_cost: {
        highest: totalRanking[0] || null,
        lowest: totalRanking.length ? totalRanking[totalRanking.length - 1] : null,
        ordered: totalRanking
      },
      cost_per_km: {
        highest: costPerKmRanking[0] || null,
        lowest: costPerKmRanking.length ? costPerKmRanking[costPerKmRanking.length - 1] : null,
        ordered: costPerKmRanking
      }
    }
  };
}

module.exports = {
  calculateFuelConsumption,
  createMonthlyReport,
  monthEnd,
  monthStart
};
