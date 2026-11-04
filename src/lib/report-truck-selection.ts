export type ReportTruckSelectionInput = string | string[] | undefined;

export function normalizeReportTruckSelection(
  input: ReportTruckSelectionInput,
  availableTruckIds: string[]
) {
  const requested = (Array.isArray(input) ? input : input ? [input] : [])
    .flatMap((value) => value.split(","))
    .map((value) => value.trim())
    .filter((value) => value && value !== "all");
  const available = new Set(availableTruckIds);
  const selected = [...new Set(requested)].filter((id) => available.has(id));
  return selected.length === available.size ? [] : selected;
}

export function reportIncludesTruck(
  truckId: string | null | undefined,
  selectedTruckIds: string[]
) {
  return selectedTruckIds.length === 0 || Boolean(truckId && selectedTruckIds.includes(truckId));
}

export function fixedExpensesForTruckSelection<T extends { truck_id?: string | null }>(
  expenses: T[],
  selectedTruckIds: string[]
) {
  return expenses.filter((expense) => reportIncludesTruck(expense.truck_id, selectedTruckIds));
}

export function reportTruckSelectionLabel(
  selectedTruckIds: string[],
  totalTrucks: number
) {
  if (selectedTruckIds.length === 0 || selectedTruckIds.length === totalTrucks) {
    return `${totalTrucks} ${totalTrucks === 1 ? "truck" : "trucks"}`;
  }
  return `${selectedTruckIds.length} ${selectedTruckIds.length === 1 ? "truck" : "trucks"}`;
}
