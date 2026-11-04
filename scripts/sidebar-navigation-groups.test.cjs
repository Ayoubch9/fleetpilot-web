const fs = require("fs");
const assert = require("assert");

const shell = fs.readFileSync("src/components/app-shell.tsx", "utf8");
const settings = fs.readFileSync("src/app/settings/settings-center.tsx", "utf8");
const settingsPage = fs.readFileSync("src/app/settings/page.tsx", "utf8");

assert.ok(shell.includes('label="Loads"'), "Loads should be a visible expandable group");
assert.ok(shell.includes('label="Expenses"'), "Expenses should be a visible expandable group");
assert.ok(shell.includes('["decision", "Load Decision", "/load-decision"]'));
assert.ok(shell.includes('["maintenance", "Maintenance", "/maintenance"]'));
assert.ok(shell.includes('["business-costs", "Business Costs", "/settings?tab=business-costs"]'));
assert.ok(shell.includes("<summary"), "Groups must use keyboard-accessible disclosure controls");
assert.ok(shell.includes('open={expanded}'), "The current section should expand on its active route");
assert.ok(shell.includes('font-[600] tracking-[-.01em]'), "Group labels should match the weight of primary navigation");
assert.ok(shell.includes('"bg-[#e8f5ec] text-[#166534]"'), "Active group labels must stay readable in the light sidebar theme");
assert.ok(shell.includes('"text-[#334155] hover:bg-[#edf2f7] hover:text-[#102238]"'), "Inactive group labels must match the dark sidebar text contrast");
assert.ok(settingsPage.includes('params.tab === "business-costs"'), "Business Costs shortcut should reach Settings tab state from the server page");
assert.ok(settings.includes("initialBusinessCosts ? \"business-costs\" : \"profile\""));
assert.ok(settings.includes('url.searchParams.delete("tab")'), "Leaving the shortcut tab should clear its query parameter");

console.log("sidebar navigation group checks passed");
