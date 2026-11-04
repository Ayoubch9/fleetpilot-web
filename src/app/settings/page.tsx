import AppShell from "@/components/app-shell";
import { getMileVoxaAccount } from "@/lib/fleetpilot-account";
import SettingsCenter from "./settings-center";
import { isPublicBetaEnabled } from "@/lib/beta-access";
import styles from "./settings-control-center.module.css";

export default async function SettingsPage({
  searchParams,
}: {
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>;
}) {
  const params = await searchParams;
  const initialBusinessCosts = params.tab === "business-costs";
  const publicBeta = isPublicBetaEnabled();
  const {
    supabase,
    user,
    fullName,
    avatarUrl,
    companyName,
    role,
    businessRole,
  } = await getMileVoxaAccount();

  const { data: membership } = await supabase
    .from("company_members")
    .select("company_id")
    .eq("user_id", user.id)
    .maybeSingle();

  const companyResult = membership?.company_id
    ? await supabase
        .from("companies")
        .select(
          "name, legal_name, dot_number, mc_number, phone, email, address_line1, address_line2, city, state, postal_code, country, timezone"
        )
        .eq("id", membership.company_id)
        .maybeSingle()
    : { data: null, error: null };

  const companyProfileReady = !Boolean(
    companyResult.error &&
      /column .*legal_name.* does not exist|could not find.*legal_name|schema cache/i.test(
        companyResult.error.message
      )
  );

  const preferencesResult = await supabase
    .from("user_preferences")
    .select(
      "language, currency, date_format, distance_unit, time_format, week_start, default_period, timezone, compact_tables, notify_load_updates, notify_maintenance, notify_weekly_summary, notify_product_updates"
    )
    .eq("user_id", user.id)
    .maybeSingle();

  const [
    companyFeeResult,
    fixedExpensesResult,
    fixedExpenseRatesResult,
    fixedExpenseTruckResult,
    companyTrucksResult,
  ] = membership?.company_id
    ? await Promise.all([
        supabase
          .from("company_fee_settings")
          .select(
            "id, company_id, revenue_fee_percent, mileage_fee_per_mile, is_revenue_fee_active, is_mileage_fee_active"
          )
          .eq("company_id", membership.company_id)
          .maybeSingle(),
        supabase
          .from("weekly_fixed_expenses")
          .select("id, company_id, name, amount, is_active")
          .eq("company_id", membership.company_id)
          .order("name"),
        supabase
          .from("weekly_fixed_expense_rates")
          .select("id, company_id, weekly_fixed_expense_id, amount, is_active, effective_week_start, created_at")
          .eq("company_id", membership.company_id)
          .order("effective_week_start", { ascending: true })
          .order("created_at", { ascending: true }),
        supabase
          .from("weekly_fixed_expenses")
          .select("id, truck_id")
          .eq("company_id", membership.company_id),
        supabase
          .from("trucks")
          .select("id, unit_number")
          .eq("company_id", membership.company_id)
          .order("unit_number"),
      ])
    : [
        { data: null, error: null },
        { data: [], error: null },
        { data: [], error: null },
        { data: [], error: null },
        { data: [], error: null },
      ];

  const businessCostsReady = !Boolean(
    companyFeeResult.error ||
      fixedExpensesResult.error
  );
  const fixedExpenseRatesReady = !Boolean(fixedExpenseRatesResult.error);
  const fixedExpenseTruckAssignmentReady = !Boolean(
    fixedExpenseTruckResult.error || companyTrucksResult.error
  );
  const fixedTruckByExpenseId = new Map(
    (fixedExpenseTruckResult.data || []).map((row) => [row.id, row.truck_id])
  );


  const billingResult = membership?.company_id
    ? await supabase
        .from("billing_customers")
        .select(
          "subscription_status, current_period_end, trial_started_at, trial_ends_at, plan_name, created_at"
        )
        .eq("company_id", membership.company_id)
        .maybeSingle()
    : { data: null, error: null };

  const billingStorageReady = !Boolean(
    billingResult.error &&
      /column .*trial_started_at.* does not exist|column .*trial_ends_at.* does not exist|could not find.*trial_started_at|schema cache/i.test(
        billingResult.error.message
      )
  );

  const fallbackTrialStart = user.created_at;
  const fallbackTrialEnd = new Date(
    new Date(fallbackTrialStart).getTime() + 14 * 24 * 60 * 60 * 1000
  ).toISOString();

  const subscriptionInfo = {
    planName: billingResult.data?.plan_name || "MileVoxa Pro",
    status: billingResult.data?.subscription_status || "trialing",
    trialStartedAt:
      billingResult.data?.trial_started_at ||
      billingResult.data?.created_at ||
      fallbackTrialStart,
    trialEndsAt:
      billingResult.data?.trial_ends_at ||
      fallbackTrialEnd,
    currentPeriodEnd: billingResult.data?.current_period_end || null,
    storageReady: billingStorageReady,
  };

  const preferencesReady = !Boolean(
    preferencesResult.error &&
      /relation .*user_preferences.* does not exist|could not find the table|column .*time_format.* does not exist|could not find.*time_format|schema cache/i.test(
        preferencesResult.error.message
      )
  );

  return (
    <AppShell
      active="settings"
      fullName={fullName}
      companyName={companyName}
      role={role}
    >
      <div className={`fp-tool-page ${styles.page}`}>
        <div className="fp-tool-heading">
          <div>
            <h1>Settings</h1>
            <p>Manage your MileVoxa account, company, preferences and security.</p>
          </div>
        </div>

        <SettingsCenter
          initialBusinessCosts={initialBusinessCosts}
          userId={user.id}
          companyId={membership?.company_id || ""}
          fullName={fullName}
          avatarUrl={avatarUrl}
          email={user.email || ""}
          companyName={companyName || ""}
          role={role || ""}
          businessRole={businessRole}
          initialCompanyProfile={
            companyProfileReady ? companyResult.data : null
          }
          companyProfileReady={companyProfileReady}
          initialPreferences={preferencesResult.data}
          preferencesReady={preferencesReady}
          initialCompanyFeeSettings={companyFeeResult.data}
          initialFixedExpenses={(fixedExpensesResult.data || []).map((row) => ({
            ...row,
            truck_id: fixedTruckByExpenseId.get(row.id) || null,
          }))}
          initialFixedExpenseRates={fixedExpenseRatesResult.data || []}
          companyTrucks={companyTrucksResult.data || []}
          businessCostsReady={businessCostsReady}
          fixedExpenseRatesReady={fixedExpenseRatesReady}
          fixedExpenseTruckAssignmentReady={fixedExpenseTruckAssignmentReady}
          deletionPending={false}
          subscriptionInfo={subscriptionInfo}
          publicBeta={publicBeta}
        />
      </div>
    </AppShell>
  );
}
