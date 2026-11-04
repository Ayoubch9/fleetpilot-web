const fs = require("fs");
const ts = require("typescript");
const vm = require("vm");
const assert = require("assert");

function transpile(path) {
  const js = ts.transpileModule(fs.readFileSync(path, "utf8"), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
  }).outputText;
  const moduleBox = { exports: {} };
  vm.runInNewContext(js, { module: moduleBox, exports: moduleBox.exports });
  return moduleBox.exports;
}

const { calculateFuelCostIndicators } = transpile("src/lib/fuel-analytics-metrics.ts");
const indicators = calculateFuelCostIndicators({
  fuelSpend: 1200,
  loadMiles: 3000,
  loadCount: 6,
  transactionCount: 4,
  grossRevenue: 6000,
});
assert.strictEqual(indicators.fuelCostPerMile, 0.4);
assert.strictEqual(indicators.fuelSpendPerLoad, 200);
assert.strictEqual(indicators.averagePurchaseAmount, 300);
assert.strictEqual(indicators.fuelSpendShareOfRevenue, 20);

const empty = calculateFuelCostIndicators({
  fuelSpend: 0,
  loadMiles: 0,
  loadCount: 0,
  transactionCount: 0,
  grossRevenue: 0,
});
assert.strictEqual(empty.fuelCostPerMile, null);
assert.strictEqual(empty.fuelSpendPerLoad, null);
assert.strictEqual(empty.averagePurchaseAmount, null);
assert.strictEqual(empty.fuelSpendShareOfRevenue, null);

const page = fs.readFileSync("src/app/fuel/page.tsx", "utf8");
const bottomGrid = page.indexOf('<div className="fp-fuel-bottom-grid mt-4">');
const defReport = page.indexOf('<section className="fp-fuel-def-report mt-4">');
assert.ok(bottomGrid >= 0 && defReport > bottomGrid, "DEF details stay after the main fuel analysis and transactions");
assert.ok(page.includes('label="Fuel Cost / Mile"'));
assert.ok(page.includes('label="Fuel Spend / Load"'));
assert.ok(page.includes('label="Average Purchase"'));
assert.ok(page.includes('label="Fuel / Revenue"'));
assert.ok(page.includes("fuelSpend: totalFuelSpend"));
assert.ok(page.includes("transactionCount: fuelExpenses.length"));

console.log("fuel analytics analysis expansion checks passed");
