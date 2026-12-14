const fs = require("fs");
const assert = require("assert");

const page = fs.readFileSync("src/app/dashboard/page.tsx", "utf8");
const styles = fs.readFileSync("src/app/dashboard/dashboard-control-center-v1.css", "utf8");

assert.match(
  page,
  /tone=\{netProfit > 0 \? "green" : netProfit < 0 \? "red" : "blue"\}/,
  "dashboard profit tone should reflect the sign of the actual net profit"
);

for (const tone of ["green", "red"]) {
  assert.match(
    styles,
    new RegExp(`\\.fp-dashboard-metric\\[data-tone="${tone}"\\]::before`),
    `${tone} net profit should have a matching accent color`
  );
  assert.match(
    styles,
    new RegExp(`\\.fp-dashboard-metric\\[data-tone="${tone}"\\] \\.fp-dashboard-metric-value`),
    `${tone} net profit should have a matching amount color`
  );
  assert.match(
    styles,
    new RegExp(`\\.fp-dashboard-metric\\[data-tone="${tone}"\\] \\.fp-dashboard-metric-icon`),
    `${tone} net profit should have a matching icon color`
  );
}

assert.doesNotMatch(
  styles,
  /\.fp-dashboard-metric:nth-child\(1\) \.fp-dashboard-metric-(?:value|icon)/,
  "profit value and icon colors must not be hardcoded by card position"
);

console.log("Dashboard profit tone styles follow the net profit value.");
