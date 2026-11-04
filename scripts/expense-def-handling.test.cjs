const fs=require("fs");
const ts=require("typescript");
const vm=require("vm");
const assert=require("assert");

function transpile(path, requireMap={}) {
  const source=fs.readFileSync(path,"utf8");
  const js=ts.transpileModule(source,{
    compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2020,esModuleInterop:true}
  }).outputText;
  const moduleBox={exports:{}};
  vm.runInNewContext(js,{
    module:moduleBox,
    exports:moduleBox.exports,
    require:(id)=>id in requireMap ? requireMap[id] : require(id),
    Map,
    Set,
  });
  return moduleBox.exports;
}

const taxonomy=transpile("src/lib/expense-taxonomy.ts",{
  "@/lib/chart-palette":{CHART_PALETTE:{green:"#16853B",purple:"#7C3AED",navy:"#102238",amber:"#EA580C",red:"#DC2626",gray:"#64748B"}}
});
const summary=transpile("src/lib/expense-fuel-summary.ts",{
  "@/lib/expense-taxonomy":taxonomy
});
const page=fs.readFileSync("src/app/expenses/page.tsx","utf8");
const addForm=fs.readFileSync("src/app/expenses/add-expense-form.tsx","utf8");
const actions=fs.readFileSync("src/app/expenses/expense-actions.tsx","utf8");
const filters=fs.readFileSync("src/app/expenses/expense-filters.tsx","utf8");
const quick=fs.readFileSync("src/app/expenses/expense-quick-actions.tsx","utf8");
const dashboard=fs.readFileSync("src/app/dashboard/dashboard-quick-actions.tsx","utf8");
const fuelPage=fs.readFileSync("src/app/fuel/page.tsx","utf8");

const totals=summary.summarizeFuelAndDefExpenses([
  {category:"Fuel",amount:2200,gallons:400,fuel_price_per_gallon:5.5},
  {category:"DEF",amount:50,gallons:10,fuel_price_per_gallon:5},
  {category:"Maintenance",amount:100,gallons:null,fuel_price_per_gallon:null},
]);
assert.strictEqual(totals.fuelSpend,2200);
assert.strictEqual(totals.defSpend,50);
assert.strictEqual(totals.totalFuelSpend,2250,"Fuel Expenses combines diesel and DEF spend");
assert.strictEqual(totals.defGallons,10);
assert.strictEqual(totals.defAveragePrice,5);
assert.ok(page.includes("DEF Details"));
assert.ok(page.includes("Fuel ${money(fuelSummary.fuelSpend)} + DEF ${money(fuelSummary.defSpend)}"));
assert.ok(page.includes("expenseUnitPrice(expense)"));
assert.ok(addForm.includes('"DEF"'));
assert.ok(addForm.includes('category === "Fuel" || category === "DEF"'));
assert.ok(actions.includes('"DEF"'));
assert.ok(actions.includes('category==="Fuel"||category==="DEF"'));
assert.ok(filters.includes('<option value="def">DEF</option>'));
assert.ok(quick.includes('<option value="DEF">DEF</option>'));
assert.ok(dashboard.includes('"DEF"'));
assert.ok(dashboard.includes('expenseCategory === "DEF"'));
assert.ok(fuelPage.includes('.eq("category", "Fuel")'),"Fuel Analytics continues to use diesel Fuel records only");
assert.ok(fuelPage.includes('.eq("category", "DEF")'),"Fuel Analytics displays DEF through its separate report query");
assert.ok(fuelPage.includes("const estimatedMpg =\n    totalGallons > 0 ? loadMiles / totalGallons : 0"),"diesel MPG remains based on Fuel gallons only");

console.log("expense-def-handling checks passed");
