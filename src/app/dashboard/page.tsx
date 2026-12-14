import { CHART_PALETTE } from "@/lib/chart-palette";
import { formatMoney, formatPercent } from "@/lib/format";
import Link from "next/link";
import { redirect } from "next/navigation";
import { cookies } from "next/headers";
import AppShell from "@/components/app-shell";
import { SectionPanel, EmptyState } from "@/components/fleet-ui";
import DashboardQuickActions from "./dashboard-quick-actions";
import { BetaFeedbackTrigger } from "@/components/beta-feedback-center";
import { ActionCenterCard } from "@/components/action-center-card";
import { getActionCenterAlerts } from "@/lib/action-center";
import { getMileVoxaAccount } from "@/lib/fleetpilot-account";
import {
  dbDate,
  displayDate,
  parseDate,
  plusDays,
  selectedWeek,
  weekEnd,
} from "@/lib/fleetpilot-week";
import {
  buildExpenseBreakdown,
  buildWeekActivity,
  calculateTrend,
  calculateWeekFinance,
  numberValue,
  type TrendResult,
} from "@/lib/week-finance";
import {
  fetchDashboardFleetSupport,
  fetchDashboardTrendHistory,
  fetchWeekLedger,
  type DashboardTrendPoint,
} from "@/lib/week-ledger";

type SearchParams = Promise<{
  week?: string;
}>;

type RawTruck = {
  id?: string | null;
  unit_number?: string | null;
  current_mileage?: number | string | null;
  status?: string | null;
};

type RawMaintenanceDue = {
  truck_id?: string | null;
  next_service_mileage?: number | string | null;
  next_service_date?: string | null;
};

type RawLoadOption = {
  id?: string | null;
  load_number?: string | null;
  pickup?: string | null;
  delivery?: string | null;
  pickup_date?: string | null;
  status?: string | null;
};

function money(value: number): string {
  return formatMoney(value);
}

function sameDate(a: Date, b: Date): boolean {
  return dbDate(a) === dbDate(b);
}

function isActiveTruck(status?: string | null): boolean {
  const normalized = (status ?? "").trim().toUpperCase();
  if (["INACTIVE", "PARKED", "OUT OF SERVICE", "OUT"].includes(normalized)) {
    return false;
  }
  return normalized === "" ||
    ["ACTIVE", "AVAILABLE", "RUNNING", "IN SERVICE"].includes(normalized);
}

function trendCopy(trend: TrendResult | null): string {
  if (!trend) return "No comparable prior week";
  if (trend.direction === "flat") return "No material change vs previous week";
  return `${trend.direction === "up" ? "↑" : "↓"} ${formatPercent(
    Math.abs(trend.percent)
  )} vs previous week`;
}

function expenseTrendTone(trend: TrendResult | null) {
  if (!trend) return "neutral" as const;
  if (trend.direction === "down") return "positive" as const;
  if (trend.direction === "up") return "negative" as const;
  return "neutral" as const;
}

export default async function DashboardPage({
  searchParams,
}: {
  searchParams: SearchParams;
}) {
  const params = await searchParams;
  const { supabase, fullName, companyName, role, entitlement } =
    await getMileVoxaAccount();

  const today = new Date();
  const currentWeekStart = selectedWeek(undefined);
  const cookieStore = await cookies();
  const rememberedWeek = cookieStore.get("fleetpilot_week")?.value;

  const selectedWeekStart = selectedWeek(params.week || rememberedWeek);
  if (selectedWeekStart.getTime() > currentWeekStart.getTime()) {
    redirect("/dashboard");
  }

  const selectedWeekEnd = weekEnd(selectedWeekStart);
  const isCurrentWeek = sameDate(selectedWeekStart, currentWeekStart);

  const todayClean = new Date(
    today.getFullYear(),
    today.getMonth(),
    today.getDate()
  );
  const weekProgressDays = isCurrentWeek
    ? Math.min(
        7,
        Math.max(
          1,
          Math.floor(
            (todayClean.getTime() - selectedWeekStart.getTime()) /
              (24 * 60 * 60 * 1000)
          ) + 1
        )
      )
    : 7;
  const weekProgressPercent = Math.round((weekProgressDays / 7) * 100);
  const weekDaysRemaining = Math.max(0, 7 - weekProgressDays);
  const settlementHref = isCurrentWeek
    ? "/settlement"
    : `/settlement?week=${dbDate(selectedWeekStart)}`;

  const previousWeekStart = plusDays(selectedWeekStart, -7);

  const [
    currentWeekResult,
    previousWeekResult,
    fleetSupport,
    trendHistoryResult,
  ] = await Promise.all([
    fetchWeekLedger(supabase, selectedWeekStart),
    fetchWeekLedger(supabase, previousWeekStart),
    fetchDashboardFleetSupport(supabase),
    fetchDashboardTrendHistory(supabase, selectedWeekStart, 8),
  ]);

  const ledger = currentWeekResult.ledger;
  const previousLedger = previousWeekResult.ledger;
  const finance = calculateWeekFinance(ledger);
  const previousFinance = calculateWeekFinance(previousLedger);

  const errors = [
    ...currentWeekResult.errors,
    ...previousWeekResult.errors,
    ...fleetSupport.errors,
    ...trendHistoryResult.errors,
  ];

  const loads = ledger.loads;

  const trucks = fleetSupport.trucks as RawTruck[];
  const maintenanceRows =
    fleetSupport.maintenanceDueRows as RawMaintenanceDue[];
  const quickActionLoads = (fleetSupport.loads as RawLoadOption[])
    .filter(
      (load): load is RawLoadOption & { id: string } =>
        Boolean(load.id) &&
        !["CANCELLED", "EXPIRED"].includes(
          String(load.status || "").trim().toUpperCase()
        )
    )
    .map((load) => ({
      id: load.id,
      load_number: load.load_number || "Load",
      pickup: load.pickup || "",
      delivery: load.delivery || "",
    }));

  const {
    grossRevenue,
    totalMiles,
    totalExpenses,
    netProfit,
    profitMargin,
  } = finance;

  const netProfitTrend = calculateTrend(
    netProfit,
    previousFinance.netProfit
  );
  const grossRevenueTrend = calculateTrend(
    grossRevenue,
    previousFinance.grossRevenue
  );
  const totalExpensesTrend = calculateTrend(
    totalExpenses,
    previousFinance.totalExpenses
  );
  const marginTrend =
    profitMargin == null || previousFinance.profitMargin == null
      ? null
      : calculateTrend(profitMargin, previousFinance.profitMargin);

  const dashboardTrendPoints = trendHistoryResult.points;
  const netProfitSeries = dashboardTrendPoints.map((point) => ({
    weekStart: point.weekStart,
    value: point.netProfit,
  }));
  const grossRevenueSeries = dashboardTrendPoints.map((point) => ({
    weekStart: point.weekStart,
    value: point.grossRevenue,
  }));
  const totalExpensesSeries = dashboardTrendPoints.map((point) => ({
    weekStart: point.weekStart,
    value: point.totalExpenses,
  }));
  const profitMarginSeries = dashboardTrendPoints.map((point) => ({
    weekStart: point.weekStart,
    value: point.profitMargin,
  }));

  const activity = buildWeekActivity(ledger).slice(0, 5);
  const expenseBreakdownDataRaw = buildExpenseBreakdown(ledger);
  const expenseBreakdownTotal = expenseBreakdownDataRaw.reduce(
    (sum, item) => sum + item.value,
    0
  );

  const activeTrucks = trucks.filter((truck) => isActiveTruck(truck.status));
  const quickActionTrucks = activeTrucks
    .filter(
      (truck): truck is RawTruck & { id: string; unit_number: string } =>
        Boolean(truck.id && truck.unit_number)
    )
    .map((truck) => ({
      id: truck.id,
      unit_number: truck.unit_number,
      current_mileage: numberValue(truck.current_mileage),
    }));

  const activeTruckIds = new Set(
    activeTrucks
      .map((truck) => truck.id)
      .filter((id): id is string => Boolean(id))
  );

  const truckMileage = new Map<string, number>();
  for (const truck of activeTrucks) {
    if (truck.id) {
      truckMileage.set(truck.id, numberValue(truck.current_mileage));
    }
  }

  const cleanToday = new Date(
    today.getFullYear(),
    today.getMonth(),
    today.getDate()
  );

  let maintenanceDueCount = 0;

  for (const record of maintenanceRows) {
    if (!record.truck_id || !activeTruckIds.has(record.truck_id)) continue;

    let due = false;

    if (record.next_service_mileage != null) {
      const currentMileage = truckMileage.get(record.truck_id) ?? 0;
      if (currentMileage >= numberValue(record.next_service_mileage)) {
        due = true;
      }
    }

    if (record.next_service_date) {
      const dueDate = parseDate(record.next_service_date);
      if (dueDate && dueDate.getTime() <= cleanToday.getTime()) {
        due = true;
      }
    }

    if (due) maintenanceDueCount += 1;
  }


  const actionCenter = await getActionCenterAlerts(supabase);

  const firstName = fullName.split(/\s+/)[0] || "Driver";  const expenseBreakdownColor = (label: string, index: number) => {
    const byLabel: Record<string, string> = {
      Fuel: "#10B981",
      Maintenance: "#102238",
      Tolls: "#D97706",
      Insurance: "#DC2626",
      Other: "#94A3B8",
      "Truck Payment": "#059669",
    };

    const fallback = [
      "#10B981",
      "#102238",
      "#D97706",
      "#DC2626",
      "#94A3B8",
      "#059669",
    ] as const;

    return byLabel[label] || fallback[index % fallback.length];
  };



  const expenseBreakdownData = expenseBreakdownDataRaw.map((item, index) => ({
    ...item,
    color: expenseBreakdownColor(item.label, index),
  }));


  return (
    <AppShell
      active="overview"
      fullName={fullName}
      companyName={companyName}
      role={role}
    >
      <div className="fp-page mv-control-center-dashboard">
        <section className="fp-hero-exact min-h-[138px] rounded-[14px] border border-[#dfe7ef] px-7 py-6">
          <div className="relative z-10 max-w-[620px]">
            <h1 className="text-[30px] font-[800] tracking-[-.05em] text-[#0b1730] sm:text-[37px]">
              Good evening, <span className="text-[#16853B]">{firstName}</span> 👋
            </h1>
            <p className="mt-1.5 text-[13px] font-[500] text-[#64778f]">
              Keep moving forward. Every mile counts.
            </p>
            <div className="mt-3 fp-overline">
              MileVoxa Control Center
            </div>
          </div>
          <div className="absolute bottom-5 right-8 z-10 hidden text-right text-[10px] font-[700] uppercase tracking-[.27em] text-white drop-shadow-lg xl:block">
            Drive<br />Smarter.<br />Earn More.
            <div className="ml-auto mt-2 h-[3px] w-9 bg-[#16853B]" />
          </div>
        </section>

        {entitlement.publicBeta && (
          <div className="fp-beta-dashboard-banner">
            <div>
              <span>PUBLIC BETA</span>
              <strong>Free Beta Access</strong>
              <p>You have free access during the MileVoxa public beta. Paid plans will be announced later.</p>
            </div>
            <BetaFeedbackTrigger
              className="fp-beta-dashboard-feedback"
              label="Send Feedback"
              context="Dashboard"
            />
          </div>
        )}

        {errors.length > 0 && (
          <div className="mt-3 rounded-[10px] border border-[#ffcf82] bg-[#fff6e7] px-4 py-3 text-[10px] font-bold text-[#966217]">
            Some dashboard data could not be loaded. Successfully returned data is still shown.
          </div>
        )}

        <div className="fp-kpi-strip mt-3">
          <DashboardMetric
            label="Net Profit"
            value={money(netProfit)}
            tone={netProfit > 0 ? "green" : netProfit < 0 ? "red" : "blue"}
            icon="$"
            change={trendCopy(netProfitTrend)}
            changeTone={netProfitTrend?.tone || "neutral"}
            series={netProfitSeries}
            valueKind="money"
          />
          <DashboardMetric
            label="Gross Revenue"
            value={money(grossRevenue)}
            tone="blue"
            icon="▥"
            change={trendCopy(grossRevenueTrend)}
            changeTone={grossRevenueTrend?.tone || "neutral"}
            series={grossRevenueSeries}
            valueKind="money"
          />
          <DashboardMetric
            label="Total Expenses"
            value={money(totalExpenses)}
            tone="red"
            icon="◉"
            change={trendCopy(totalExpensesTrend)}
            changeTone={expenseTrendTone(totalExpensesTrend)}
            series={totalExpensesSeries}
            valueKind="money"
          />
          <DashboardMetric
            label="Profit Margin"
            value={profitMargin == null ? "n/a" : formatPercent(profitMargin)}
            tone={profitMargin != null && profitMargin > 0 ? "green" : "purple"}
            icon="%"
            change={profitMargin == null ? "Awaiting recorded loads" : trendCopy(marginTrend)}
            changeTone={marginTrend?.tone || "neutral"}
            series={profitMarginSeries}
            valueKind="percent"
          />
        </div>

        <div className="mt-3">
          <ActionCenterCard alerts={actionCenter.alerts} stateAvailable={actionCenter.stateAvailable} compact />
        </div>

<div className="fp-dashboard-master mt-3">
  <div className="fp-dashboard-left">
    <div className="fp-dashboard-analytics-row">
      <SectionPanel
        className="fp-chart-card"
        title="Revenue vs Expenses"
      >
        <div className="px-4 pb-4">
          <BarChart points={dashboardTrendPoints} />
        </div>
      </SectionPanel>

      <SectionPanel
        className="fp-breakdown-card"
        title="Expense Breakdown"
        right={<Link href="/expenses" className="text-[9px] font-[700] text-[#16853B]">View Details →</Link>}
      >
        <div className="grid h-[250px] items-center gap-4 px-4 pb-4 md:grid-cols-[145px_minmax(0,1fr)]">
          <ExpenseDonut
            total={expenseBreakdownTotal}
            items={expenseBreakdownData}
          />

          <div className="grid grid-rows-6 gap-[8px]">
            {expenseBreakdownData.map((item) => (
              <ExpenseLegendRow
                key={item.label}
                label={item.label}
                value={item.value}
                total={expenseBreakdownTotal}
                color={item.color}
              />
            ))}
          </div>
        </div>
      </SectionPanel>
    </div>

    <div className="fp-dashboard-recent-row mt-3">
              <SectionPanel
                className="fp-recent-card"
                title="Recent Loads"
                right={
                  <Link
                    href="/loads"
                    className="fp-recent-loads-view-all flex items-center gap-1 text-[9px] font-[600] text-[#16853B]"
                  >
                    View All <span className="text-[11px]">→</span>
                  </Link>
                }
              >
                <div className="fp-recent-loads-wrap px-3 pb-3">
                  <div className="overflow-hidden">
                    <table className="fp-recent-loads-table w-full border-separate border-spacing-0">
                      <thead>
                        <tr>
                          <th>#</th>
                          <th>Route</th>
                          <th>Date</th>
                          <th>Miles</th>
                          <th>Revenue</th>
                          <th>Profit</th>
                          <th>Status</th>
                        </tr>
                      </thead>
                      <tbody>
                        {loads.slice(-5).reverse().map((load, index) => {
                          const loadRevenue = numberValue(load.rate);
                          const loadMiles =
                            numberValue(load.loaded_miles) +
                            numberValue(load.deadhead_miles);

                          // Dashboard doesn't yet have complete load-level allocated
                          // cost data. Use the weekly net margin as the display signal
                          // so the visual column is still consistent with MileVoxa's
                          // real accounting instead of inventing a random number.
                          const marginRatio =
                            grossRevenue > 0
                              ? Math.max(0, Math.min(1, netProfit / grossRevenue))
                              : 0;

                          const estimatedLoadProfit = loadRevenue * marginRatio;

                          return (
                            <tr key={`${load.load_number}-${index}`}>
                              <td className="fp-load-id">
                                #{load.load_number || "—"}
                              </td>
                              <td className="fp-load-route" title={`${compactLocation(load.pickup)} → ${compactLocation(load.delivery)}`}>
                                <span>{compactLocation(load.pickup)}</span>
                                <span className="mx-1 text-[#93a1b0]">→</span>
                                <span>{compactLocation(load.delivery)}</span>
                              </td>
                              <td>{shortDate(load.pickup_date)}</td>
                              <td>{loadMiles.toLocaleString(undefined, { maximumFractionDigits: 0 })}</td>
                              <td className="fp-load-money">{money(loadRevenue)}</td>
                              <td className="fp-load-profit">
                                {money(estimatedLoadProfit)}
                              </td>
                              <td>
                                <span className="fp-load-status">
                                  {load.status || "Recorded"}
                                </span>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>

                    {loads.length === 0 && (
                      <div className="fp-recent-loads-empty">
                        <span className="fp-recent-loads-empty-icon" aria-hidden="true">📦</span>
                        <p>No loads recorded for this week yet.</p>
                        <Link href="/loads#add-load" className="fp-recent-loads-empty-button">
                          Record First Load
                        </Link>
                      </div>
                    )}
                  </div>
                </div>
              </SectionPanel>

      <SectionPanel
        className="fp-activity-card"
        title="Recent Activity"
        right={
          <span className="flex items-center gap-1 text-[9px] font-[600] text-[#16853B]">
            View All <span className="text-[11px]">→</span>
          </span>
        }
      >
        <div className="fp-activity-list px-3 pb-3">
          {activity.map((event) => (
            <Activity
              key={event.id}
              type={event.type}
              text={event.text}
              amount={
                event.amount == null
                  ? "—"
                  : event.amount < 0
                    ? `-${money(Math.abs(event.amount))}`
                    : money(event.amount)
              }
              when={shortDate(event.occurredOn)}
            />
          ))}
          {activity.length === 0 && (
            <EmptyState text="No activity this week yet - add your first load/expense." />
          )}
        </div>
      </SectionPanel>
    </div>

    <div className="fp-dashboard-left-footer mt-3">
      <SectionPanel
                  title="Fleet Status"
                  right={<Link href="/trucks" className="text-[9px] font-[700] text-[#16853B]">View Fleet →</Link>}
                >
                  <div className="fp-fleet-status-grid px-4 pb-4">
                    <FleetKpi label="Active Trucks" value={`${activeTrucks.length}`} icon="truck" />
                    <FleetKpi label="Service Due" value={`${maintenanceDueCount}`} icon="service" />
                    <FleetKpi label="Total Loads Wk" value={`${loads.length}`} icon="loads" />
                    <FleetKpi label="Total Miles Wk" value={totalMiles.toLocaleString(undefined, { maximumFractionDigits: 0 })} icon="miles" />
                  </div>
                </SectionPanel>

                <div className="fp-quote-card relative overflow-hidden rounded-[13px] border border-[#d7e2ec] bg-[url('/milevoxa-hero-clean.jpg')] bg-cover bg-center shadow-[0_8px_28px_rgba(29,65,102,.08)]">
                  <div className="absolute inset-0 bg-gradient-to-r from-[#102238]/95 via-[#102238]/55 to-transparent" />
                  <div className="relative z-10 max-w-[390px] p-5 text-white">
                    <div className="text-[17px] font-[700] leading-6 tracking-[-.02em]">
                      “Success is a long haul<br />built on daily discipline.”
                    </div>
                    <div className="mt-2 text-[10px] text-white/75">Keep pushing forward.</div>
                    <div className="mt-4 h-[3px] w-10 bg-[#16853B]" />
                  </div>
    </div>

    </div>
  </div>

  <aside className="fp-dashboard-right-rail">
    <SectionPanel className="fp-side-compact fp-week-progress-card" title="Week Progress">
      <Link href={settlementHref} className="fp-week-progress-link">
        <ProgressRing value={weekProgressPercent} />
        <div className="fp-week-progress-copy">
          <div className="fp-week-progress-range">
            {displayDate(selectedWeekStart)} – {displayDate(selectedWeekEnd)}
          </div>

          <div className="fp-week-progress-state">
            {isCurrentWeek ? "Current Week" : "Selected Week"}
          </div>

          <div className="fp-week-progress-detail">
            {isCurrentWeek ? (
              <>
                <strong>{weekProgressDays} of 7 days</strong>
                <span>
                  {weekDaysRemaining === 0
                    ? "Week complete"
                    : `${weekDaysRemaining} day${weekDaysRemaining === 1 ? "" : "s"} remaining`}
                </span>
              </>
            ) : (
              <>
                <strong>7 of 7 days</strong>
                <span>Week complete</span>
              </>
            )}
          </div>

          <span className="fp-week-progress-open">
            View settlement →
          </span>
        </div>
      </Link>
    </SectionPanel>

    <SectionPanel className="fp-quick-actions-card" title="Quick Actions">
      <DashboardQuickActions trucks={quickActionTrucks} loads={quickActionLoads} />
    </SectionPanel>

    <SectionPanel
      className="fp-side-ai fp-pilot-card"
      title={
        <span className="flex items-center gap-2">
          <span>Pilot AI</span>
          <span className="rounded-full border border-[#8bc7ff] bg-[#edf7ff] px-2 py-[2px] text-[7px] font-[700] text-[#16853B]">
            Beta
          </span>
        </span>
      }
    >
      <div className="px-3 pb-3">
                <div className="fp-pilot-intro">
          <p className="fp-pilot-summary">
            Get instant answers about your numbers, catch margin leaks, and make informed load decisions.
          </p>
        </div>

        <Link href="/pilot-ai" className="fp-pilot-start mt-3">
          Start a conversation <span>→</span>
        </Link>

        <div className="fp-pilot-questions mt-3">
          {[
            "Why was my profit lower this week?",
            "Which truck is most profitable?",
            "Show me my fuel spending trends",
            "What maintenance is due soon?",
          ].map((question) => (
            <Link
              key={question}
              href={`/pilot-ai?q=${encodeURIComponent(question)}`}
              className="fp-pilot-question"
              title={question}
            >
              <span className="fp-pilot-question-icon">?</span>
              <span className="truncate">{question}</span>
            </Link>
          ))}
        </div>
      </div>
    </SectionPanel>
  </aside>
        </div>
      </div>
    </AppShell>
  );
}


type DashboardMetricPoint = {
  weekStart: string;
  value: number | null;
};

function DashboardMetric({
  label,
  value,
  tone,
  icon,
  change,
  changeTone = "neutral",
  series,
  valueKind = "money",
}: {
  label: string;
  value: string;
  tone: "green" | "blue" | "red" | "purple";
  icon: string;
  change: string;
  changeTone?: "positive" | "negative" | "neutral";
  series: DashboardMetricPoint[];
  valueKind?: "money" | "percent";
}) {
  const palette = {
    green: { stroke: "#16853B", soft: "#eaf8f0", text: "#16853B" },
    blue: { stroke: CHART_PALETTE.navy, soft: "rgba(16,34,56,.08)", text: CHART_PALETTE.navy },
    red: { stroke: CHART_PALETTE.red, soft: "#fff0f1", text: "#eb5862" },
    purple: { stroke: CHART_PALETTE.purple, soft: "#f1efff", text: "#6b5fe9" },
  }[tone];

  return (
    <div className="fp-dashboard-metric" data-empty={value === "n/a" ? "true" : "false"} data-tone={tone}>
      <div
        className="fp-dashboard-metric-icon"
        style={{ backgroundColor: palette.soft, color: palette.text }}
      >
        {icon}
      </div>

      <div className="fp-dashboard-metric-copy">
        <div className="fp-dashboard-metric-label">{label}</div>
        <div className="fp-number fp-dashboard-metric-value">{value}</div>
        <div
          className="fp-dashboard-metric-change"
          style={{
            color:
              changeTone === "positive"
                ? CHART_PALETTE.green
                : changeTone === "negative"
                  ? CHART_PALETTE.red
                  : CHART_PALETTE.gray,
          }}
        >
          {change}
        </div>
      </div>

      <div className="fp-dashboard-metric-chart">
        <MetricMiniChart
          tone={tone}
          series={series}
          valueKind={valueKind}
          label={label}
        />
      </div>
    </div>
  );
}

function MetricMiniChart({
  tone,
  series,
  valueKind,
  label,
}: {
  tone: "green" | "blue" | "red" | "purple";
  series: DashboardMetricPoint[];
  valueKind: "money" | "percent";
  label: string;
}) {
  const palette = {
    green: { stroke: CHART_PALETTE.green, fill: "rgba(22,133,59,.11)" },
    blue: { stroke: CHART_PALETTE.navy, fill: "rgba(16,34,56,.10)" },
    red: { stroke: CHART_PALETTE.red, fill: "rgba(220,38,38,.10)" },
    purple: { stroke: CHART_PALETTE.purple, fill: "rgba(124,58,237,.10)" },
  }[tone];

  const usable = series.filter(
    (point): point is { weekStart: string; value: number } =>
      typeof point.value === "number" && Number.isFinite(point.value)
  );

  if (usable.length === 0) {
    return (
      <div className="fp-dashboard-metric-chart-empty">
        No trend data
      </div>
    );
  }

  const width = 116;
  const height = 50;
  const padX = 4;
  const padTop = 4;
  const padBottom = 8;
  const values = usable.map((point) => point.value);
  const minValue = Math.min(...values);
  const maxValue = Math.max(...values);
  const spread = Math.max(maxValue - minValue, Math.abs(maxValue) * 0.08, 1);
  const domainMin = minValue - spread * 0.16;
  const domainMax = maxValue + spread * 0.16;
  const plotHeight = height - padTop - padBottom;
  const plotWidth = width - padX * 2;
  const step = usable.length > 1 ? plotWidth / (usable.length - 1) : 0;

  const yFor = (value: number) =>
    padTop +
    ((domainMax - value) / Math.max(domainMax - domainMin, 1)) * plotHeight;

  const coords = usable.map((point, index) => ({
    x: padX + index * step,
    y: yFor(point.value),
    ...point,
  }));

  const points = coords.map((point) => `${point.x},${point.y}`).join(" ");
  const area = [
    `M ${coords[0].x} ${coords[0].y}`,
    ...coords.slice(1).map((point) => `L ${point.x} ${point.y}`),
    `L ${coords[coords.length - 1].x} ${height - padBottom + 1}`,
    `L ${coords[0].x} ${height - padBottom + 1}`,
    "Z",
  ].join(" ");

  const formatPointValue = (value: number) =>
    valueKind === "percent" ? formatPercent(value) : formatMoney(value);

  const gradientId = `dashboard-metric-${tone}-${label
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")}`;

  return (
    <svg
      viewBox={`0 0 ${width} ${height}`}
      className="fp-dashboard-metric-svg"
      role="img"
      aria-label={`${label} trend over the last ${usable.length} weeks`}
      preserveAspectRatio="none"
    >
      <defs>
        <linearGradient id={gradientId} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor={palette.stroke} stopOpacity=".18" />
          <stop offset="1" stopColor={palette.stroke} stopOpacity="0" />
        </linearGradient>
      </defs>

      <line
        x1={padX}
        y1={height - padBottom}
        x2={width - padX}
        y2={height - padBottom}
        stroke="#E5EBF1"
        strokeWidth=".8"
      />

      <path d={area} fill={`url(#${gradientId})`} />

      {coords.length > 1 && (
        <polyline
          points={points}
          fill="none"
          stroke={palette.stroke}
          strokeWidth="2"
          vectorEffect="non-scaling-stroke"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      )}

      {coords.map((point, index) => (
        <g key={`${point.weekStart}-${index}`}>
          <title>
            {`${point.weekStart}: ${formatPointValue(point.value)}`}
          </title>
          <circle
            cx={point.x}
            cy={point.y}
            r={index === coords.length - 1 ? 2.6 : 1.35}
            fill={index === coords.length - 1 ? "#fff" : palette.stroke}
            stroke={palette.stroke}
            strokeWidth={index === coords.length - 1 ? 1.7 : 0}
            vectorEffect="non-scaling-stroke"
            opacity={index === coords.length - 1 ? 1 : .7}
          />
        </g>
      ))}
    </svg>
  );
}

const revenueChartColors = {
  revenue: CHART_PALETTE.navy,
  expenses: "#10B981",
} as const;

function BarChart({
  points,
}: {
  points: DashboardTrendPoint[];
}) {
  const chartPoints = points.slice(-5);
  const noActivity = chartPoints.every(
    (point) => point.grossRevenue === 0 && point.totalExpenses === 0
  );

  const rawMax = Math.max(
    4000,
    ...chartPoints.flatMap((point) => [
      point.grossRevenue,
      point.totalExpenses,
    ]),
    1
  );

  const chartMax = Math.max(4000, Math.ceil(rawMax / 1000) * 1000);
  const gridSteps = 4;

  return (
    <div className="pt-1">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2 text-[9px] font-[600] text-[#60728a]">
        <span>{chartPoints.length} recent weeks · Monday–Sunday</span>
        <span className="flex items-center gap-4">
          <ChartLegend color={revenueChartColors.revenue} label="Revenue" />
          <ChartLegend color={revenueChartColors.expenses} label="Expenses" />
        </span>
      </div>

      <div className="grid grid-cols-[34px_minmax(0,1fr)] gap-2">
        <div className="relative h-[176px]">
          {Array.from({ length: gridSteps + 1 }).map((_, index) => {
            const value = chartMax - (chartMax / gridSteps) * index;

            return (
              <span
                key={index}
                className="absolute right-0 -translate-y-1/2 text-[8px] font-[500] text-[#71839a]"
                style={{ top: `${(index / gridSteps) * 100}%` }}
              >
                {value === 0 ? "$0" : `$${Math.round(value / 1000)}K`}
              </span>
            );
          })}
        </div>

        <div>
          <div className="relative h-[176px] border-b border-l border-[#d7e1eb]">
            {Array.from({ length: gridSteps + 1 }).map((_, index) => (
              <div
                key={`horizontal-${index}`}
                className="absolute left-0 right-0 border-t border-[#e3eaf1]"
                style={{ top: `${(index / gridSteps) * 100}%` }}
              />
            ))}

            <div
              className="absolute inset-0 grid items-end px-[10px]"
              style={{
                gridTemplateColumns: `repeat(${Math.max(chartPoints.length, 1)}, minmax(0, 1fr))`,
              }}
            >
              {chartPoints.map((point) => {
                const start = parseDate(point.weekStart);
                const range = start
                  ? `${displayDate(start)} – ${displayDate(weekEnd(start))}`
                  : point.weekStart;
                const detail = `${range}: Revenue ${money(point.grossRevenue)}, Expenses ${money(point.totalExpenses)}`;
                const labelsAreClose =
                  Math.abs(point.grossRevenue - point.totalExpenses) / chartMax * 176 < 10;

                return (
                  <div
                    key={point.weekStart}
                    role="group"
                    aria-label={detail}
                    title={detail}
                    className="flex h-full items-end justify-center gap-[4px]"
                  >
                    <ChartBar
                      value={point.grossRevenue}
                      max={chartMax}
                      color={revenueChartColors.revenue}
                      labelOffset={labelsAreClose ? 8 : 0}
                    />
                    <ChartBar
                      value={point.totalExpenses}
                      max={chartMax}
                      color={revenueChartColors.expenses}
                    />
                  </div>
                );
              })}
              {chartPoints.length === 0 && (
                <div className="flex h-full items-center justify-center text-[9px] font-[600] text-[#71839a]">
                  No weekly data is available yet.
                </div>
              )}
              {noActivity && chartPoints.length > 0 && (
                <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
                  <span className="rounded-full border border-[#d7e1eb] bg-[#f8fafc]/95 px-3 py-1.5 text-[9px] font-[600] text-[#71839a]">
                    No revenue or expenses recorded in these weeks
                  </span>
                </div>
              )}
            </div>
          </div>

          <div
            className="mt-2 grid px-[2px] text-center text-[8px] font-[500] text-[#71839a]"
            style={{
              gridTemplateColumns: `repeat(${Math.max(chartPoints.length, 1)}, minmax(0, 1fr))`,
            }}
          >
            {chartPoints.map((point) => {
              const start = parseDate(point.weekStart);
              return (
                <span key={point.weekStart} title={point.weekStart}>
                  {start ? displayDate(start) : point.weekStart}
                </span>
              );
            })}
            {chartPoints.length === 0 && <span>—</span>}
          </div>
        </div>
      </div>
    </div>
  );
}

function ChartBar({
  value,
  max,
  color,
  labelOffset = 0,
}: {
  value: number;
  max: number;
  color: string;
  labelOffset?: number;
}) {
  const height = value > 0 ? Math.max(2.5, Math.min(100, (value / max) * 100)) : 0;

  return (
    <div
      className="relative h-full w-[10px] flex-none"
    >
      {value > 0 && (
        <span
          aria-hidden="true"
          className="absolute left-1/2 z-10 -translate-x-1/2 whitespace-nowrap font-mono text-[6px] font-[700] leading-[7px]"
          style={{
            bottom: `calc(${height}% + ${labelOffset + 2}px)`,
            color,
          }}
        >
          {formatChartAmount(value)}
        </span>
      )}
      <span
        className="absolute bottom-0 left-0 right-0 rounded-t-[1.5px]"
        style={{
          height: `${height}%`,
          backgroundColor: color,
        }}
      />
    </div>
  );
}

function formatChartAmount(value: number) {
  if (value >= 1000) {
    return `$${(value / 1000).toFixed(1).replace(/\.0$/, "")}k`;
  }

  return `$${Math.round(value)}`;
}

function ChartLegend({
  color,
  label,
}: {
  color: string;
  label: string;
}) {
  return (
    <span className="flex items-center gap-1.5">
      <span
        className="h-[9px] w-[9px] rounded-full"
        style={{ backgroundColor: color }}
      />
      {label}
    </span>
  );
}

function ExpenseDonut({
  total,
  items,
}: {
  total: number;
  items: readonly {
    label: string;
    value: number;
    color: string;
  }[];
}) {
  let cursor = 0;

  const stops = items.map((item) => {
    const share = total > 0 ? (item.value / total) * 100 : 0;
    const start = cursor;
    const end = cursor + share;
    cursor = end;
    return `${item.color} ${start}% ${end}%`;
  });

  const background =
    total > 0
      ? `conic-gradient(${stops.join(", ")})`
      : "conic-gradient(#e8eef4 0 100%)";

  return (
    <div
      className="relative mx-auto flex h-[145px] w-[145px] items-center justify-center rounded-full"
      style={{ background }}
    >
      <div className="flex h-[86px] w-[86px] flex-col items-center justify-center rounded-full bg-white">
        <div className="fp-number text-[13px] font-[800] text-[#0B1730]">
          {money(total)}
        </div>
        <div className="mt-1 text-[8px] font-[600] text-[#71839a]">
          Total
        </div>
      </div>
    </div>
  );
}

function ExpenseLegendRow({
  label,
  value,
  total,
  color,
}: {
  label: string;
  value: number;
  total: number;
  color: string;
}) {
  const percentage = total > 0 ? (value / total) * 100 : 0;

  return (
    <div className="grid min-h-[21px] grid-cols-[minmax(0,1fr)_38px] items-center gap-3">
      <div className="flex min-w-0 items-center gap-2.5">
        <span
          className="h-[10px] w-[10px] shrink-0 rounded-full"
          style={{ backgroundColor: color }}
        />
        <span className="truncate text-[10px] font-[600] text-[#51657d]">
          {label}
        </span>
      </div>

      <span className="text-right text-[10px] font-[700] tabular-nums text-[#0B1730]">
        {formatPercent(percentage)}
      </span>
    </div>
  );
}

function ProgressRing({ value }: { value: number }) {
  return (
    <div className="relative flex h-[74px] w-[74px] items-center justify-center rounded-full"
      style={{ background: `conic-gradient(#17c978 ${value}%, #e7edf3 0)` }}>
      <div className="flex h-[55px] w-[55px] items-center justify-center rounded-full bg-white text-[11px] font-[700] text-[#0B1730]">
        {value}%
      </div>
    </div>
  );
}





function Activity({
  type,
  text,
  amount,
  when,
}: {
  type: "load" | "fuel" | "maintenance" | "expense";
  text: string;
  amount: string;
  when: string;
}) {
  const config = {
    load: { bg: "var(--mv-cc-navy)", amount: "var(--mv-cc-green-hover)" },
    fuel: { bg: "var(--mv-cc-green)", amount: "var(--mv-cc-red)" },
    maintenance: { bg: "var(--mv-cc-deep)", amount: "var(--mv-cc-red)" },
    expense: { bg: "var(--mv-cc-border-dark)", amount: "var(--mv-cc-red)" },
  }[type];

  return (
    <div className="fp-activity-row">
      <div
        className="fp-activity-icon"
        style={{ backgroundColor: config.bg }}
      >
        <ActivityIcon type={type} />
      </div>

      <div className="fp-activity-text" title={text}>
        {text}
      </div>

      <div
        className="fp-activity-amount"
        style={{ color: config.amount }}
      >
        {amount}
      </div>

      <div className="fp-activity-time">
        {when}
      </div>
    </div>
  );
}

function ActivityIcon({
  type,
}: {
  type: "load" | "fuel" | "maintenance" | "expense";
}) {
  const common = {
    viewBox: "0 0 24 24",
    className: "h-[13px] w-[13px] fill-none stroke-white",
    strokeWidth: 1.8,
    strokeLinecap: "round" as const,
    strokeLinejoin: "round" as const,
  };

  if (type === "load") {
    return (
      <svg {...common}>
        <rect x="4" y="6" width="13" height="10" rx="1.5" />
        <path d="M17 9h2l2 3v4h-4" />
        <circle cx="8" cy="18" r="1.8" />
        <circle cx="18" cy="18" r="1.8" />
      </svg>
    );
  }

  if (type === "fuel") {
    return (
      <svg {...common}>
        <path d="M6 3h9v18H6z" />
        <path d="M8 7h5" />
        <path d="M15 8h2l2 3v6a2 2 0 0 0 2 2" />
      </svg>
    );
  }

  if (type === "maintenance") {
    return (
      <svg {...common}>
        <path d="M14.5 6a4 4 0 0 0-5 5L4 16.5 7.5 20l5.5-5.5a4 4 0 0 0 5-5L15.5 12 12 8.5 14.5 6Z" />
      </svg>
    );
  }


  return (
    <svg {...common}>
      <path d="M6 3h8l4 4v14H6z" />
      <path d="M14 3v5h5" />
      <path d="M9 13h6M9 17h6" />
    </svg>
  );
}

function FleetKpi({
  label,
  value,
  icon,
}: {
  label: string;
  value: string;
  icon: "truck" | "service" | "loads" | "miles";
}) {
  return (
    <div className="fp-fleet-kpi">
      <div className="fp-fleet-kpi-icon">
        <FleetKpiIcon type={icon} />
      </div>

      <div className="fp-number mt-2 text-[19px] font-[800] text-[#0B1730]">
        {value}
      </div>

      <div className="mt-1 text-[8px] font-[600] leading-[1.35] text-[#6d8096]">
        {label}
      </div>
    </div>
  );
}

function FleetKpiIcon({
  type,
}: {
  type: "truck" | "service" | "loads" | "miles";
}) {
  const common = {
    viewBox: "0 0 24 24",
    className: "h-[16px] w-[16px] fill-none stroke-[#16853B]",
    strokeWidth: 1.8,
    strokeLinecap: "round" as const,
    strokeLinejoin: "round" as const,
  };

  if (type === "truck") {
    return (
      <svg {...common}>
        <path d="M3 6h11v10H3z" />
        <path d="M14 9h4l3 3v4h-7z" />
        <circle cx="7" cy="18" r="2" />
        <circle cx="18" cy="18" r="2" />
      </svg>
    );
  }

  if (type === "service") {
    return (
      <svg {...common}>
        <path d="M14.5 6a4 4 0 0 0-5 5L4 16.5 7.5 20l5.5-5.5a4 4 0 0 0 5-5L15.5 12 12 8.5 14.5 6Z" />
      </svg>
    );
  }

  if (type === "loads") {
    return (
      <svg {...common}>
        <path d="M6 3h8l4 4v14H6z" />
        <path d="M14 3v5h5" />
        <path d="M9 13h6M9 17h6" />
      </svg>
    );
  }

  return (
    <svg {...common}>
      <path d="M5 20 8 4M19 20 16 4" />
      <path d="M12 5v3M12 11v3M12 17v2" />
    </svg>
  );
}



function compactLocation(value?: string | null) {
  if (!value) return "—";

  const trimmed = value.trim();

  // Preserve city/state style while preventing long routes from dominating the row.
  const parts = trimmed.split(",").map((part) => part.trim()).filter(Boolean);

  if (parts.length >= 2) {
    return `${parts[0]}, ${parts[1]}`;
  }

  return trimmed;
}

function shortDate(v?: string | null) {
  if (!v) return "—";
  return new Date(`${v.slice(0,10)}T12:00:00`).toLocaleDateString("en-US", { month: "short", day: "numeric" });
}
