const fs=require("fs");
const assert=require("assert");

const css=fs.readFileSync("src/app/globals.css","utf8");
const shell=fs.readFileSync("src/components/app-shell.tsx","utf8");
const sharedShell=fs.readFileSync("src/app/app-shell-consistency-v1.css","utf8");

assert.ok(css.includes("MileVoxa Stable Responsive System v4.3.34"));
assert.ok(css.includes("--mv-app-canvas:1480px"));
assert.ok(css.includes("@media(min-width:1200px)"));
assert.ok(css.includes("@media(min-width:744px) and (max-width:1199px)"));
assert.ok(css.includes("@media(min-width:744px) and (max-width:1023px)"));
assert.ok(css.includes("@media(min-width:651px) and (max-width:1299px)"));
assert.ok(css.includes("grid-template-columns:repeat(2,minmax(0,1fr))!important"));
assert.ok(css.includes("max-width:var(--mv-app-canvas)!important"));
assert.ok(css.includes("overflow-x:auto!important"));
assert.match(css,/\.mv-app-shell \.fp-mobile-bottom-nav,\s*\.mv-app-shell \.fp-mobile-more-backdrop\s*\{\s*display:none!important;/);

assert.ok(sharedShell.includes("@media (min-width: 744px) and (max-width: 1023px)"));
assert.ok(sharedShell.includes("width: 184px !important;"));
assert.ok(sharedShell.includes("margin-left: 184px !important;"));
const tabletShell = sharedShell.match(/@media \(min-width: 744px\) and \(max-width: 1023px\) \{([\s\S]*?)\n\}/);
assert.ok(tabletShell, "tablet sidebar styles should have a dedicated breakpoint");
assert.ok(
  tabletShell[1].includes("flex-direction: column !important;"),
  "tablet sidebar should stack its brand and navigation vertically"
);

assert.ok(shell.includes("fp-app-content"));
assert.ok(shell.includes("fp-app-header"));
assert.ok(shell.includes("fp-app-mobile-brand"));
assert.ok(shell.includes("fp-app-global-search"));
assert.ok(shell.includes("fp-app-week-selector"));

console.log("stable-responsive-system checks passed");
