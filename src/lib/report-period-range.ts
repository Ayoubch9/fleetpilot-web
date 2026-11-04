export type StandardReportPeriod = "week" | "month" | "year";

function plusDays(date: Date, days: number) {
  const result = new Date(date.getFullYear(), date.getMonth(), date.getDate());
  result.setDate(result.getDate() + days);
  return result;
}

function monday(date: Date) {
  const result = new Date(date.getFullYear(), date.getMonth(), date.getDate());
  const offset = (result.getDay() + 6) % 7;
  result.setDate(result.getDate() - offset);
  return result;
}

export function standardReportRange(
  period: StandardReportPeriod,
  anchor: Date
) {
  if (period === "month") {
    const start = new Date(anchor.getFullYear(), anchor.getMonth(), 1);
    const end = new Date(anchor.getFullYear(), anchor.getMonth() + 1, 0);

    // A month opening on Sunday starts at the next Monday so that Sunday's
    // report activity remains with its prior Monday–Sunday work week.
    if (start.getDay() === 0) start.setDate(start.getDate() + 1);

    return { start, end };
  }

  if (period === "year") {
    return {
      start: new Date(anchor.getFullYear(), 0, 1),
      end: new Date(anchor.getFullYear(), 11, 31),
    };
  }

  const start = monday(anchor);
  return { start, end: plusDays(start, 6) };
}
