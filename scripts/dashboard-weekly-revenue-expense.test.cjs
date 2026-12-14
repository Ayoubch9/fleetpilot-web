const fs = require("fs");
const assert = require("assert");

const page = fs.readFileSync("src/app/dashboard/page.tsx", "utf8");
const chartStart = page.indexOf("function BarChart(");
const chartEnd = page.indexOf("function ChartBar(", chartStart);
assert.ok(chartStart >= 0 && chartEnd > chartStart, "weekly finance chart should exist");

const chart = page.slice(chartStart, chartEnd);

assert.match(
  page,
  /<BarChart points=\{dashboardTrendPoints\} \/>/,
  "Dashboard chart should use its real weekly finance history"
);
assert.match(chart, /points\.slice\(-5\)/, "chart should show the latest five weeks");
assert.match(chart, /point\.grossRevenue/, "weekly bars should use each week's revenue");
assert.match(chart, /point\.totalExpenses/, "weekly bars should use each week's expenses");
assert.match(chart, /weekEnd\(start\)/, "weekly details should include the full reporting week");
assert.match(chart, /aria-label=\{detail\}/, "weekly bar groups should expose accessible details");
assert.match(
  chart,
  /No revenue or expenses recorded in these weeks/,
  "empty weeks should be clearly identified"
);
assert.doesNotMatch(
  chart,
  /revenueFactors|expenseFactors|profitFactors/,
  "chart should not synthesize daily values from weekly totals"
);
assert.doesNotMatch(
  chart,
  /label="Profit"/,
  "weekly comparison should show Revenue and Expenses only"
);

console.log("Dashboard compares real weekly revenue and expenses.");
