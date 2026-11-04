export type DatedFixedExpenseRate = {
  id?: string | null;
  effective_week_start?: string | null;
  created_at?: string | null;
};

/** The latest appended row wins when a weekly rate is corrected in-place in time. */
export function latestFixedExpenseRateForWeek<T extends DatedFixedExpenseRate>(
  rates: T[],
  weekStart: string
): T | undefined {
  return rates
    .filter((rate) =>
      Boolean(rate.effective_week_start) &&
      rate.effective_week_start!.slice(0, 10) <= weekStart.slice(0, 10)
    )
    .sort((a, b) =>
      (b.effective_week_start || "").localeCompare(a.effective_week_start || "") ||
      (b.created_at || "").localeCompare(a.created_at || "") ||
      (b.id || "").localeCompare(a.id || "")
    )[0];
}
