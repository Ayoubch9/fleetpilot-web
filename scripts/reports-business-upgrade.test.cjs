const fs=require("fs");
const assert=require("assert");
const vm=require("vm");
const ts=require("typescript");

const page=fs.readFileSync("src/app/reports/page.tsx","utf8");
const settingsPage=fs.readFileSync("src/app/settings/settings-center.tsx","utf8");
const assignmentMigration=fs.readFileSync("supabase_fixed_expense_truck_assignment_setup.sql","utf8");
const actions=fs.readFileSync("src/app/reports/report-actions.tsx","utf8");
const periods=fs.readFileSync("src/app/reports/report-period-controls.tsx","utf8");
const css=fs.readFileSync("src/app/globals.css","utf8");

assert.ok(periods.includes('"week", "month", "year"'));
assert.ok(page.includes("Fixed Expenses"));
assert.ok(page.includes("Company Revenue Fee"));
assert.ok(page.includes("Odometer Mileage Fee"));
assert.ok(page.includes("Reimbursements"));
assert.ok(page.includes("Fuel Cost"));
assert.ok(page.includes("Maintenance Activity"));
assert.ok(page.includes("Truck Performance"));
assert.ok(page.includes("weekly_fixed_expenses"));
assert.ok(page.includes("getActiveReportWorkWeeks"));
assert.ok(page.includes("normalizeReportTruckSelection"));
assert.ok(page.includes("reportIncludesTruck"));
assert.ok(page.includes("fixedExpensesForWeek(fixed, fixedRates, weekStart)"));
assert.ok(page.includes("[...activeWorkWeekKeys].reduce("));
assert.ok(page.includes("fixedExpensesForTruckSelection("));
assert.ok(!page.includes("fixedExpenseAllocationRatio"));
assert.ok(settingsPage.includes('truck_id: newFixedTruckId'));
assert.ok(settingsPage.includes(".update({ name, truck_id: row.truck_id })"));
assert.ok(settingsPage.includes("Your fleet"));
assert.ok(settingsPage.includes('id="fp-fixed-truck-filter"'));
assert.ok(settingsPage.includes('value={`truck:${truck.id}`}'));
assert.ok(settingsPage.includes('value="missing">No cost set'));
assert.ok(settingsPage.includes('value="unassigned">Company / unassigned costs'));
assert.ok(settingsPage.includes("No cost set"));
assert.ok(settingsPage.includes('aria-expanded={addFixedExpenseOpen}'));
assert.ok(settingsPage.includes("Choose Edit to change a cost or its start week."));
assert.ok(assignmentMigration.includes("add column if not exists truck_id uuid"));
assert.ok(assignmentMigration.includes("and truck.company_id = new.company_id"));
assert.ok(assignmentMigration.includes("on delete set null"));
assert.ok(page.includes("activeWorkWeekKeys.has(weekKey)"));
assert.ok(page.includes('load.status === "CANCELLED" || load.status === "EXPIRED"'));
assert.ok(page.includes("Weekly fixed expenses are included only for weeks with a valid load that is not cancelled or expired."));
assert.ok(page.includes('row.fixed.toFixed(2)'));
assert.ok(page.includes("weekly_odometer_records"));
assert.ok(page.includes("company_fee_settings"));
assert.ok(page.includes("reimbursements"));
assert.ok(actions.includes("Run Custom Report"));
assert.ok(actions.includes("Schedule Report"));
assert.ok(actions.includes("Download Calendar Schedule"));
assert.ok(actions.includes("Automatic emailed reports are not enabled yet."));
assert.ok(css.includes("MileVoxa Reports Business Upgrade v4.3.55"));

const activeWeeksSource=fs.readFileSync("src/lib/report-week-fixed-expenses.ts","utf8");
const activeWeeksJs=ts.transpileModule(activeWeeksSource,{
  compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2020}
}).outputText;
const activeWeeksModule={exports:{}};
vm.runInNewContext(activeWeeksJs,{module:activeWeeksModule,exports:activeWeeksModule.exports});
const activeWeeks=activeWeeksModule.exports.getActiveReportWorkWeeks;
assert.deepStrictEqual(
  Array.from(activeWeeks(
    ["2026-10-05","2026-10-12","2026-10-19"],
    ["2026-10-05","2026-10-05",null,"2026-10-26","2026-10-19"]
  )).sort(),
  ["2026-10-05","2026-10-19"],
  "charge weekly fixed costs once for each report week containing a load"
);
assert.strictEqual(activeWeeks(["2026-10-05"],[null]).size,0,"no loads means no weekly fixed cost");

const truckSelectionSource=fs.readFileSync("src/lib/report-truck-selection.ts","utf8");
const truckSelectionJs=ts.transpileModule(truckSelectionSource,{
  compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2020}
}).outputText;
const truckSelectionModule={exports:{}};
vm.runInNewContext(truckSelectionJs,{module:truckSelectionModule,exports:truckSelectionModule.exports});
const {normalizeReportTruckSelection,reportIncludesTruck,reportTruckSelectionLabel,fixedExpensesForTruckSelection}=truckSelectionModule.exports;
assert.deepStrictEqual(
  Array.from(normalizeReportTruckSelection(["truck-1","truck-2","truck-1","unknown"],["truck-1","truck-2","truck-3"])),
  ["truck-1","truck-2"],
  "custom reports accept multiple valid selected trucks and ignore duplicate or unknown IDs"
);
assert.deepStrictEqual(
  Array.from(normalizeReportTruckSelection(["truck-1","truck-2","truck-3"],["truck-1","truck-2","truck-3"])),
  [],
  "selecting every truck is normalized to the All Trucks scope"
);
assert.strictEqual(reportIncludesTruck("truck-2",["truck-1","truck-2"]),true,"selected trucks remain in report scope");
assert.strictEqual(reportIncludesTruck("truck-3",["truck-1","truck-2"]),false,"unselected trucks are excluded from report scope");
assert.strictEqual(reportIncludesTruck(null,["truck-1"]),false,"unassigned records are excluded from a partial truck report");
assert.strictEqual(reportIncludesTruck(null,[]),true,"all-truck reports retain unassigned company records");
assert.deepStrictEqual(
  Array.from(fixedExpensesForTruckSelection([
    {id:"lease-1",truck_id:"truck-1",amount:125},
    {id:"lease-2",truck_id:"truck-2",amount:175},
    {id:"other-truck-lease",truck_id:"truck-3",amount:200},
    {id:"company-cost",truck_id:null,amount:100}
  ],["truck-1","truck-2"])).reduce((sum, row) => sum + row.amount, 0),
  300,
  "partial reports total the full lease costs assigned to both selected trucks and exclude other or unassigned costs"
);
assert.deepStrictEqual(
  Array.from(fixedExpensesForTruckSelection([
    {id:"lease-1",truck_id:"truck-1"},
    {id:"company-cost",truck_id:null}
  ],[]), row => row.id),
  ["lease-1","company-cost"],
  "All Trucks reports retain both assigned and unassigned company costs"
);
assert.strictEqual(reportTruckSelectionLabel(["truck-1","truck-2"],6),"2 trucks");
assert.ok(page.includes("fixedExpensesForTruckSelection("));

console.log("reports-business-upgrade checks passed");
