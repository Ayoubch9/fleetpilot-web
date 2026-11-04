export type FuelCostIndicatorInput = {
  fuelSpend: number;
  loadMiles: number;
  loadCount: number;
  transactionCount: number;
  grossRevenue: number;
};

export function calculateFuelCostIndicators({
  fuelSpend,
  loadMiles,
  loadCount,
  transactionCount,
  grossRevenue,
}: FuelCostIndicatorInput) {
  return {
    fuelCostPerMile: loadMiles > 0 ? fuelSpend / loadMiles : null,
    fuelSpendPerLoad: loadCount > 0 ? fuelSpend / loadCount : null,
    averagePurchaseAmount:
      transactionCount > 0 ? fuelSpend / transactionCount : null,
    fuelSpendShareOfRevenue:
      grossRevenue > 0 ? (fuelSpend / grossRevenue) * 100 : null,
  };
}
