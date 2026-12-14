const fs = require("fs");
const assert = require("assert");

const styles = fs.readFileSync(
  "src/app/settlement/settlement-control-center.css",
  "utf8"
);
const page = fs.readFileSync("src/app/settlement/page.tsx", "utf8");

assert.match(
  styles,
  /@media\(max-width:1279px\)\{[\s\S]*?\.fp-settle-flow\{[\s\S]*?grid-template-columns:minmax\(0,1fr\)!important/,
  "settlement revenue flow should stack into full-width rows below desktop width"
);
assert.match(
  styles,
  /\.fp-settle-flow-step\{[\s\S]*?display:grid!important;[\s\S]*?grid-template-columns:minmax\(0,1fr\) max-content!important/,
  "each responsive flow row should reserve a separate column for its amount"
);
assert.match(
  styles,
  /\.fp-settle-flow-step strong\{text-align:right!important\}/,
  "responsive flow amounts should align to a consistent right edge"
);
assert.match(
  page,
  /label="Gross Revenue"[\s\S]*?label="Operating Costs"[\s\S]*?label="Net Profit"/,
  "the revenue, operating costs, and net profit flow should remain in sequence"
);

console.log("Weekly Settlement flow labels and amounts stay in separate aligned columns on smaller screens.");
