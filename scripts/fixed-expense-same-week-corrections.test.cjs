const fs = require("fs");
const assert = require("assert");

const settings = fs.readFileSync("src/app/settings/settings-center.tsx", "utf8");
const setup = fs.readFileSync("supabase_fixed_expense_rate_history_setup.sql", "utf8");
const upgrade = fs.readFileSync("supabase_fixed_expense_same_week_corrections_setup.sql", "utf8");
const resolver = fs.readFileSync("src/lib/fixed-expense-rate.ts", "utf8");

assert.ok(settings.includes("function isCurrentOrFutureWeek(value: string)"));
assert.ok(settings.includes("min={currentMondayIsoDate()}"));
assert.ok(settings.includes("Completed weeks are locked."));
assert.ok(!settings.includes("A rate is already recorded for that week"));
assert.ok(settings.includes(".select(\"id, company_id, weekly_fixed_expense_id, amount, is_active, effective_week_start, created_at\")"));
assert.ok(resolver.includes("b.created_at || \"\""), "same-week rows must resolve by newest created_at");
assert.ok(setup.includes("drop constraint if exists weekly_fixed_expense_rates_expense_week_unique"));
assert.ok(!setup.includes("unique (weekly_fixed_expense_id, effective_week_start)"));
assert.ok(setup.includes("date_trunc('week', timezone('America/Chicago', now())::date)::date"));
assert.ok(setup.includes("where not exists ("), "baseline seeding must remain idempotent after dropping week uniqueness");
assert.ok(upgrade.includes("drop constraint if exists weekly_fixed_expense_rates_expense_week_unique"));
assert.ok(upgrade.includes("for insert to authenticated"));
assert.ok(upgrade.includes("lower(member.role::text) = 'owner'"));
assert.ok(upgrade.includes("effective_week_start >="));

console.log("fixed expense same-week correction checks passed");
