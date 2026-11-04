const fs = require("fs");
const ts = require("typescript");
const vm = require("vm");
const assert = require("assert");

const source = fs.readFileSync("src/lib/week-finance.ts", "utf8");
const javascript = ts.transpileModule(source, {
  compilerOptions: {
    module: ts.ModuleKind.CommonJS,
    target: ts.ScriptTarget.ES2020,
    esModuleInterop: true,
  },
}).outputText;
const moduleBox = { exports: {} };
const expenseCategoryLabel = (category) => {
  const value = (category || "Other").trim().toLowerCase();
  if (value === "def" || value.includes("diesel exhaust fluid")) return "DEF";
  if (value.includes("fuel")) return "Fuel";
  if (value.includes("maintenance")) return "Maintenance";
  if (value.includes("toll")) return "Tolls";
  if (value.includes("insurance")) return "Insurance";
  return "Other";
};
vm.runInNewContext(javascript, {
  module: moduleBox,
  exports: moduleBox.exports,
  require: (id) => {
    if (id === "@/lib/expense-taxonomy") return { expenseCategoryLabel };
    if (id === "@/lib/fixed-expense-rate") {
      const helperSource = fs.readFileSync("src/lib/fixed-expense-rate.ts", "utf8");
      const helperJs = ts.transpileModule(helperSource, {
        compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
      }).outputText;
      const helperBox = { exports: {} };
      vm.runInNewContext(helperJs, { module: helperBox, exports: helperBox.exports });
      return helperBox.exports;
    }
    return {};
  },
  Map,
});

const finance = moduleBox.exports.calculateWeekFinance({
  loads: [{ rate: 1000, loaded_miles: 100, deadhead_miles: 0 }],
  expenses: [
    { category: "Fuel", amount: 100 },
    { category: "DEF", amount: 25 },
    { category: "Other", amount: 15 },
    { category: "Maintenance", amount: 30 },
  ],
  reimbursements: [],
  fixedExpenses: [],
  weekStart: "2026-11-02",
  odometers: [],
  settings: { is_revenue_fee_active: false, is_mileage_fee_active: false },
});

assert.strictEqual(finance.variableExpenses, 170);
assert.strictEqual(finance.fuelCost, 100);
assert.strictEqual(finance.defCost, 25);
assert.strictEqual(finance.otherExpenseCost, 15);
assert.strictEqual(finance.totalExpenses, 170, "DEF and Other summaries must not be added twice");
assert.strictEqual(finance.netProfit, 830);

const settlement = fs.readFileSync("src/app/settlement/page.tsx", "utf8");
const quickActions = fs.readFileSync("src/app/settlement/settlement-quick-actions.tsx", "utf8");
const fuelPage = fs.readFileSync("src/app/fuel/page.tsx", "utf8");
assert.ok(settlement.includes('label: "DEF Expenses (included above)"'));
assert.ok(settlement.includes('label: "Other Expenses (included above)"'));
assert.ok(settlement.includes('label="DEF Expenses"'));
assert.ok(settlement.includes('label="Other Expenses"'));
assert.ok(quickActions.includes("summary.defCost"));
assert.ok(quickActions.includes("summary.otherExpenseCost"));
assert.ok(fuelPage.includes('.eq("category", "Fuel")'));
assert.ok(fuelPage.includes('.eq("category", "DEF")'));
assert.ok(fuelPage.includes("<h2>DEF Report</h2>"));
assert.ok(fuelPage.includes("defSummary.defGallons"));
assert.ok(fuelPage.includes("defSummary.defAveragePrice"));
assert.ok(fuelPage.includes("No DEF purchases match the current filters."));
assert.ok(fuelPage.includes("const estimatedMpg =\n    totalGallons > 0 ? loadMiles / totalGallons : 0"));

console.log("settlement DEF/Other and Fuel Analytics DEF checks passed");
