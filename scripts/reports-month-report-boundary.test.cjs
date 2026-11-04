const fs=require("fs");
const assert=require("assert");
const vm=require("vm");
const ts=require("typescript");

const source=fs.readFileSync("src/lib/report-period-range.ts","utf8");
const page=fs.readFileSync("src/app/reports/page.tsx","utf8");
const compiled=ts.transpileModule(source,{
  compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2020}
}).outputText;
const periodModule={exports:{}};
vm.runInNewContext(compiled,{module:periodModule,exports:periodModule.exports});
const {standardReportRange}=periodModule.exports;
const dateKey=(date)=>`${date.getFullYear()}-${String(date.getMonth()+1).padStart(2,"0")}-${String(date.getDate()).padStart(2,"0")}`;
const range=(period,anchor)=>standardReportRange(period,new Date(`${anchor}T12:00:00`));

assert.strictEqual(dateKey(range("month","2026-11-15").start),"2026-11-02","a Sunday month opening starts on Monday for standard reports");
assert.strictEqual(dateKey(range("month","2026-11-15").end),"2026-11-30","Sunday boundary normalization preserves the month end");
assert.strictEqual(dateKey(range("month","2026-10-15").start),"2026-10-01","months beginning Monday through Saturday retain calendar day one");
assert.strictEqual(dateKey(range("month","2027-08-15").start),"2027-08-02","the Sunday-opening rule applies to any year");
assert.strictEqual(dateKey(range("year","2026-11-15").start),"2026-01-01","year report boundaries are unchanged");
assert.strictEqual(dateKey(range("week","2026-11-01").start),"2026-10-26","weekly reports retain Monday week boundaries");
assert.ok(page.includes("standardReportRange(period, anchor)"),"standard report data consumes the normalized range");
assert.ok(page.includes("customRange(params.from, params.to)"),"custom report dates remain exact");

console.log("reports-month-report-boundary checks passed");
