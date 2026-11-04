const fs = require("fs");
const ts = require("typescript");
const vm = require("vm");
const assert = require("assert");

const source = fs.readFileSync("src/lib/week-finance.ts", "utf8");
const js = ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
}).outputText;

const moduleBox = { exports: {} };
const expenseTaxonomy = {
  expenseCategoryLabel(category) {
    const key = String(category || "Other").trim().toLowerCase();
    if (key.includes("fuel")) return "Fuel";
    if (
      key.includes("maintenance") ||
      key.includes("repair") ||
      key.includes("service") ||
      key.includes("tire") ||
      key.includes("brake")
    ) return "Maintenance";
    if (key.includes("toll")) return "Tolls";
    if (key.includes("insurance") || key.includes("bobtail")) return "Insurance";
    return "Other";
  },
};

vm.runInNewContext(js, {
  module: moduleBox,
  exports: moduleBox.exports,
  require(id) {
    if (id === "@/lib/expense-taxonomy") return expenseTaxonomy;
    if (id === "@/lib/fixed-expense-rate") {
      const helperSource = fs.readFileSync("src/lib/fixed-expense-rate.ts", "utf8");
      const helperJs = ts.transpileModule(helperSource, {
        compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
      }).outputText;
      const helperBox = { exports: {} };
      vm.runInNewContext(helperJs, { module: helperBox, exports: helperBox.exports });
      return helperBox.exports;
    }
    return require(id);
  },
  console,
});
const domain = moduleBox.exports;

const emptyLedger = {
  loads: [],
  expenses: [],
  reimbursements: [],
  fixedExpenses: [],
  odometers: [],
  maintenance: [],
};

assert.deepStrictEqual(
  Array.from(domain.buildWeekActivity(emptyLedger)),
  [],
  "activity feed must be empty when no real ledger events exist"
);

assert.strictEqual(
  domain.calculateTrend(0, 100).tone,
  "negative",
  "zero current value must never have a green/positive trend"
);

assert.strictEqual(
  domain.calculateTrend(-1622, -1312).tone,
  "negative",
  "negative current profit must never have a green/positive trend"
);

assert.strictEqual(
  domain.calculateWeekFinance(emptyLedger).profitMargin,
  null,
  "profit margin must be n/a/null when gross revenue is zero"
);

const effectiveFixedExpense = {
  fixedExpenses: [{ id: "lease-1", name: "Truck Lease", amount: 525, is_active: true }],
  fixedExpenseRates: [
    {
      weekly_fixed_expense_id: "lease-1",
      amount: 525,
      is_active: true,
      effective_week_start: "2026-10-26",
    },
    {
      weekly_fixed_expense_id: "lease-1",
      amount: 600,
      is_active: true,
      effective_week_start: "2026-11-02",
    },
  ],
  expenses: [],
  loads: [],
  reimbursements: [],
  odometers: [],
};
assert.strictEqual(
  domain.calculateWeekFinance({ ...effectiveFixedExpense, weekStart: "2026-10-26" }).fixedTotal,
  525,
  "a new lease rate must not change the prior week"
);
assert.strictEqual(
  domain.calculateWeekFinance({ ...effectiveFixedExpense, weekStart: "2026-11-02" }).fixedTotal,
  600,
  "the new lease rate must start on its effective Monday"
);
assert.strictEqual(
  domain.calculateWeekFinance({ ...effectiveFixedExpense, weekStart: "2026-11-09" }).fixedTotal,
  600,
  "a rate remains active for later weeks until another rate is recorded"
);
const futureFixedExpense = {
  fixedExpenses: [{ id: "new-lease", name: "New Lease", amount: 700, is_active: true }],
  fixedExpenseRates: [{
    weekly_fixed_expense_id: "new-lease",
    amount: 700,
    is_active: true,
    effective_week_start: "2026-11-09",
  }],
  expenses: [], loads: [], reimbursements: [], odometers: [],
};
assert.strictEqual(
  domain.calculateWeekFinance({ ...futureFixedExpense, weekStart: "2026-11-02" }).fixedTotal,
  0,
  "a future-dated fixed expense must not be charged before its first effective week"
);

const sameWeekFixedExpense = {
  fixedExpenses: [{ id: "lease-correction", name: "Truck Lease", amount: 500, is_active: true }],
  fixedExpenseRates: [
    {
      id: "before-correction",
      weekly_fixed_expense_id: "lease-correction",
      amount: 400,
      is_active: true,
      effective_week_start: "2026-10-26",
      created_at: "2026-10-20T12:00:00.000Z",
    },
    {
      id: "current-original",
      weekly_fixed_expense_id: "lease-correction",
      amount: 500,
      is_active: true,
      effective_week_start: "2026-11-02",
      created_at: "2026-10-29T12:00:00.000Z",
    },
    {
      id: "current-correction",
      weekly_fixed_expense_id: "lease-correction",
      amount: 500,
      is_active: false,
      effective_week_start: "2026-11-02",
      created_at: "2026-11-03T12:00:00.000Z",
    },
  ],
  expenses: [], loads: [], reimbursements: [], odometers: [],
};
assert.strictEqual(
  domain.calculateWeekFinance({ ...sameWeekFixedExpense, weekStart: "2026-10-26" }).fixedTotal,
  400,
  "a same-week current correction must not alter a completed week"
);
assert.strictEqual(
  domain.calculateWeekFinance({ ...sameWeekFixedExpense, weekStart: "2026-11-02" }).fixedTotal,
  0,
  "the newest same-week inactive rate must replace the older current-week rate"
);
assert.strictEqual(
  domain.calculateWeekFinance({ ...sameWeekFixedExpense, weekStart: "2026-11-09" }).fixedTotal,
  0,
  "a same-week correction remains in effect for later weeks"
);


assert.strictEqual(
  domain.calculateTrend(0, 0),
  null,
  "trend must be hidden when the previous value is zero/non-comparable"
);

const realActivity = domain.buildWeekActivity({
  ...emptyLedger,
  expenses: [
    {
      id: "e1",
      category: "Fuel",
      vendor: "Real Vendor",
      amount: 123.45,
      expense_date: "2026-09-18",
    },
  ],
});
assert.strictEqual(realActivity.length, 1);
assert.strictEqual(realActivity[0].text, "Fuel purchase · Real Vendor");
assert.strictEqual(realActivity[0].amount, -123.45);

const fixedLedger = {
  ...emptyLedger,
  fixedExpenses: [
    { name: "Bobtail Insurance", amount: 150, is_active: true },
    { name: "IFTA", amount: 35, is_active: true },
    { name: "Insurance", amount: 375, is_active: true },
    { name: "OAI", amount: 37, is_active: true },
    { name: "Office", amount: 75, is_active: true },
    { name: "Truck Rent", amount: 950, is_active: true },
  ],
  settings: {
    is_revenue_fee_active: false,
    is_mileage_fee_active: false,
  },
};

const breakdown = Object.fromEntries(
  domain.buildExpenseBreakdown(fixedLedger).map((row) => [row.label, row.value])
);
assert.strictEqual(breakdown.Insurance, 525);
assert.strictEqual(breakdown["Truck Payment"], 950);
assert.strictEqual(breakdown.Other, 147);

console.log("dashboard-domain checks passed");
