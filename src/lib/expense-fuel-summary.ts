import { expenseCategoryKey } from "@/lib/expense-taxonomy";

type FuelExpenseInput = {
  category?: string | null;
  amount?: number | string | null;
  gallons?: number | string | null;
  fuel_price_per_gallon?: number | string | null;
};

function numberValue(value: number | string | null | undefined) {
  const parsed = Number(value || 0);
  return Number.isFinite(parsed) ? parsed : 0;
}

export function expenseUnitPrice(expense: FuelExpenseInput) {
  const storedPrice = numberValue(expense.fuel_price_per_gallon);
  if (storedPrice > 0) return storedPrice;

  const gallons = numberValue(expense.gallons);
  return gallons > 0 ? numberValue(expense.amount) / gallons : 0;
}

export function summarizeFuelAndDefExpenses(expenses: FuelExpenseInput[]) {
  let fuelSpend = 0;
  let defSpend = 0;
  let defGallons = 0;
  let weightedDefPrice = 0;

  for (const expense of expenses) {
    const amount = numberValue(expense.amount);
    const category = expenseCategoryKey(expense.category);

    if (category === "fuel") {
      fuelSpend += amount;
    } else if (category === "def") {
      const gallons = numberValue(expense.gallons);
      defSpend += amount;
      defGallons += gallons;
      if (gallons > 0) weightedDefPrice += expenseUnitPrice(expense) * gallons;
    }
  }

  return {
    fuelSpend,
    defSpend,
    totalFuelSpend: fuelSpend + defSpend,
    defGallons,
    defAveragePrice: defGallons > 0 ? weightedDefPrice / defGallons : 0,
  };
}
