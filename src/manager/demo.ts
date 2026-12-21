import type { Transaction } from "../types/transaction";
import { defaultCategories } from "../services/categoryService";
import { localDay, shift, sorted, type Ledger } from "./ledger";

export function emptyBook(): Ledger {
  return {
    accounts: [],
    transactions: [],
    currency: "USD",
    categories: defaultCategories.map((c, i) => ({ ...c, id: "cat-" + i })),
  };
}
export function demoBook(today = localDay()): Ledger {
  const book = emptyBook();
  book.accounts = [
    {
      id: "bank",
      name: "Chase Checking",
      type: "checking",
      balanceCents: 524835,
    },
    {
      id: "savings",
      name: "High-Yield Savings",
      type: "savings",
      balanceCents: 1482000,
    },
    {
      id: "card",
      name: "Chase Sapphire",
      type: "credit_card",
      balanceCents: -123450,
      creditLimitCents: 500000,
      monthlyLimitCents: 160000,
    },
    {
      id: "amex",
      name: "Amex Blue Cash",
      type: "credit_card",
      balanceCents: -38565,
      creditLimitCents: 300000,
    },
  ];
  book.monthlyBudget = 380000;
  const list: Transaction[] = [];
  function add(
    date: string,
    amountCents: number,
    merchant: string,
    category: string,
    accountId = "bank",
    transferAccountId?: string,
  ) {
    const cat = book.categories.find((c) => c.name === category);
    list.push({
      id: "example-" + list.length,
      type: transferAccountId ? "transfer" : cat?.type || "expense",
      amountCents,
      merchant,
      categoryId: cat?.id,
      accountId,
      transferAccountId,
      transactionDate: date,
      createdAt: new Date(1650000000000 + list.length * 5000).toISOString(),
      reviewed: date < shift(today, "day", -4),
    });
  }
  const merchants = [
    ["Whole Foods Market", "Groceries", "card"],
    ["Shell", "Gas", "amex"],
    ["Target", "Shopping", "card"],
    ["Sweetgreen", "Restaurants", "amex"],
    ["Kroger", "Groceries", "bank"],
    ["Amazon", "Shopping", "card"],
    ["Chipotle", "Restaurants", "amex"],
    ["Costco", "Groceries", "bank"],
    ["Marathon", "Gas", "card"],
    ["Trader Joe’s", "Groceries", "amex"],
    ["Nike", "Shopping", "card"],
    ["Starbucks", "Coffee", "amex"],
  ];
  const values = [
    3840, 6245, 17540, 4275, 8832, 13485, 2460, 13847, 5102, 14230, 16320, 840,
  ];
  for (let i = 0; i < 370; i++) {
    const day = shift(today, "day", i - 369);
    const n = Number(day.slice(-2)),
      m = Number(day.slice(5, 7));
    const [name, category, account] = merchants[(i * 7 + m) % 12];
    if (n === 1) add(day, 125000, "Apartment rent", "Rent");
    if (n === 2 || n === 16)
      add(day, 245050 + m * 115, "Direct deposit", "Paycheck");
    if (n === 5 || n === 11 || n === 19 || n === 25)
      add(day, 26000 + ((i * 1777) % 43000), "Design project", "Side Work");
    if (n === 8) add(day, 1499, "Spotify", "Subscriptions", "amex");
    if (n === 13) add(day, 16542, "Electric bill", "Home Utilities");
    if (n === 15) add(day, 65000, "Card payment", "", "bank", "card");
    if (n === 22) add(day, 24500, "Card payment", "", "bank", "amex");
    if (i < 368)
      add(
        day,
        values[(i * 7 + m) % 12] + ((i * 27) % 760),
        name,
        category,
        account,
      );
  }
  add(shift(today, "day", -1), 7899, "Amazon", "Shopping", "card");
  add(shift(today, "day", -1), 35600, "Freelance payment", "Side Work");
  add(today, 1248, "Starbucks", "Coffee", "amex");
  add(today, 8642, "Whole Foods Market", "Groceries", "card");
  book.transactions = sorted(list);
  return book;
}
