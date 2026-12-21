import type { Account } from "../types/account.ts";
import type { Transaction } from "../types/transaction.ts";
import type { Category } from "../types/category.ts";
import type { CurrencyCode } from "../types/settings.ts";

export type Ledger = {
  accounts: Account[];
  transactions: Transaction[];
  categories: Category[];
  currency: CurrencyCode;
  monthlyBudget?: number;
};
export type Change =
  | { kind: "account"; record: Account; original?: Account }
  | { kind: "deleteAccount"; id: string }
  | { kind: "save"; records: Transaction[]; edit?: boolean }
  | { kind: "delete"; id: string }
  | { kind: "review"; id: string; reviewed: boolean }
  | { kind: "settings"; currency: CurrencyCode; monthlyBudget?: number };

export function cents(value: string, signed = false) {
  const text = value.trim();
  const input = /^-?\d{1,3}(,\d{3})+(\.\d{1,2})?$/.test(text)
    ? text.replace(/,/g, "")
    : text;
  if (!/^-?(?:\d+(?:\.\d{0,2})?|\.\d{1,2})$/.test(input))
    throw Error("Enter an amount with up to two decimal places.");
  const [whole, fraction = ""] = input.replace("-", "").split(".");
  const result =
    (Number(whole) * 100 + Number(fraction.padEnd(2, "0"))) *
    (input.startsWith("-") ? -1 : 1);
  if (!signed && result <= 0) throw Error("Enter an amount greater than zero.");
  if (Math.abs(result) > 2147483647)
    throw Error("Amount exceeds the database limit.");
  return result;
}
export function localDay(d = new Date()) {
  return [
    String(d.getFullYear()).padStart(4, "0"),
    String(d.getMonth() + 1).padStart(2, "0"),
    String(d.getDate()).padStart(2, "0"),
  ].join("-");
}
export const dateOf = (iso: string) => new Date(iso + "T12:00:00");
export const displayDay = (
  iso: string,
  options: Intl.DateTimeFormatOptions = { month: "short", day: "numeric" },
) => dateOf(iso).toLocaleDateString("en-US", options);
export type Period = "day" | "week" | "month" | "year";
export function shift(iso: string, period: Period, step: number) {
  const date = dateOf(iso);
  if (period === "day" || period === "week")
    date.setDate(date.getDate() + step * (period === "week" ? 7 : 1));
  else {
    const day = date.getDate();
    date.setDate(1);
    date.setMonth(date.getMonth() + step * (period === "year" ? 12 : 1));
    const last = new Date(date.getFullYear(), date.getMonth() + 1, 0).getDate();
    date.setDate(Math.min(last, day));
  }
  return localDay(date);
}
export function windowFor(iso: string, period: Period) {
  const start =
    period === "year"
      ? iso.slice(0, 4) + "-01-01"
      : period === "month"
        ? iso.slice(0, 7) + "-01"
        : period === "week"
          ? shift(iso, "day", -(dateOf(iso).getDay() + 6) % 7)
          : iso;
  const end = shift(shift(start, period, 1), "day", -1);
  const label =
    period === "year"
      ? iso.slice(0, 4)
      : period === "month"
        ? displayDay(start, { month: "long", year: "numeric" })
        : period === "week"
          ? displayDay(start) +
            " – " +
            displayDay(end, { month: "short", day: "numeric", year: "numeric" })
          : displayDay(start, {
              month: "short",
              day: "numeric",
              year: "numeric",
            });
  return { start, end, period, label };
}
export type DateWindow = ReturnType<typeof windowFor>;
export function inWindow(items: Transaction[], range: DateWindow) {
  return items.filter(
    (t) => t.transactionDate >= range.start && t.transactionDate <= range.end,
  );
}
export function sorted(items: Transaction[]) {
  return [...items].sort(
    (a, b) =>
      b.transactionDate.localeCompare(a.transactionDate) ||
      b.createdAt.localeCompare(a.createdAt) ||
      b.id.localeCompare(a.id),
  );
}
export function totals(items: Transaction[]) {
  let income = 0,
    expense = 0;
  for (const t of items)
    if (t.type === "income") income += t.amountCents;
    else if (t.type === "expense") expense += t.amountCents;
  return { income, expense, net: income - expense };
}
export function credit(account: Account, items: Transaction[], day: string) {
  const used = Math.max(0, -account.balanceCents);
  const spent = totals(
    inWindow(items, windowFor(day, "month")).filter(
      (t) => t.accountId === account.id,
    ),
  ).expense;
  return {
    used,
    spent,
    remaining:
      account.creditLimitCents == null
        ? undefined
        : account.creditLimitCents - used,
  };
}
export function checkDuplicates(items: Transaction[]) {
  const ids = new Set<string>(),
    seen = new Map<string, string>();
  for (const t of items) {
    const key = JSON.stringify([
      t.transactionDate,
      t.type,
      t.amountCents,
      t.accountId,
      t.transferAccountId,
      t.merchant?.trim().toLowerCase() || "",
    ]);
    const first = seen.get(key);
    if (first) {
      ids.add(first);
      ids.add(t.id);
    } else seen.set(key, t.id);
  }
  return ids;
}

// Balances include all postings. Undo later postings to reconstruct the selected range.
export function report(book: Ledger, range: DateWindow, today: string) {
  const rows = inWindow(book.transactions, range);
  const previous = inWindow(
    book.transactions,
    windowFor(shift(range.start, range.period, -1), range.period),
  );
  const { income, expense, net } = totals(rows);
  const current = book.accounts.reduce((sum, a) => sum + a.balanceCents, 0);
  const closing =
    current -
    totals(book.transactions.filter((t) => t.transactionDate > range.end)).net;
  let balance = closing - net;
  const points: {
    label: string;
    date: string;
    balance: number;
    income: number;
    expense: number;
  }[] = [];
  function append(label: string, date: string, group: Transaction[]) {
    const { income, expense, net } = totals(group);
    balance += net;
    points.push({ label, date, balance, income, expense });
  }
  if (range.period === "day") {
    append("Open", "Opening balance", []);
    sorted(rows)
      .reverse()
      .forEach((t, i) =>
        append("#" + (i + 1), t.merchant || "Entry " + (i + 1), [t]),
      );
  } else {
    const byMonth = range.period === "year";
    const buckets = new Map<string, Transaction[]>();
    const key = (iso: string) => (byMonth ? iso.slice(0, 7) : iso);
    for (const row of rows) {
      const k = key(row.transactionDate);
      if (!buckets.has(k)) buckets.set(k, []);
      buckets.get(k)!.push(row);
    }
    let end = range.end;
    if (range.start <= today && today < end)
      end = rows.reduce(
        (d, t) => (t.transactionDate > d ? t.transactionDate : d),
        today,
      );
    for (
      let day = range.start;
      day <= end;
      day = shift(day, byMonth ? "month" : "day", 1)
    ) {
      const label = byMonth
        ? displayDay(day, { month: "short" })
        : range.period === "week"
          ? displayDay(day, { weekday: "short" })
          : displayDay(day);
      append(
        label,
        byMonth ? displayDay(day, { month: "long" }) : displayDay(day),
        buckets.get(key(day)) || [],
      );
    }
  }
  if (points.length === 1)
    points.unshift({
      label: "Open",
      date: "Opening balance",
      income: 0,
      expense: 0,
      balance: closing - net,
    });
  return {
    rows,
    closing,
    income,
    expense,
    net,
    previous: totals(previous),
    points,
  };
}

export function applyChange(book: Ledger, action: Change): Ledger {
  const accounts = book.accounts.map((a) => ({ ...a }));
  const lookup = (id?: string) => {
    const a = accounts.find((a) => a.id === id);
    if (!a) throw Error("Choose an existing account.");
    return a;
  };
  const transactions = new Map(book.transactions.map((t) => [t.id, t]));
  function post(t: Transaction, sign: number) {
    if (
      !Number.isInteger(t.amountCents) ||
      t.amountCents <= 0 ||
      t.amountCents > 2147483647
    )
      throw Error("Invalid amount.");
    const amount = t.amountCents * sign;
    lookup(t.accountId).balanceCents += t.type === "income" ? amount : -amount;
    if (t.type === "transfer") {
      if (t.accountId === t.transferAccountId)
        throw Error("Choose two different accounts.");
      lookup(t.transferAccountId).balanceCents += amount;
    }
  }
  switch (action.kind) {
    case "settings":
      return {
        ...book,
        currency: action.currency,
        monthlyBudget: action.monthlyBudget,
      };
    case "account": {
      const a = action.record;
      if (!a.name.trim()) throw Error("Give the account a name.");
      if (action.original) Object.assign(lookup(a.id), a);
      else accounts.push(a);
      break;
    }
    case "deleteAccount":
      if (
        book.transactions.some(
          (t) => t.accountId === action.id || t.transferAccountId === action.id,
        )
      )
        throw Error("Move or remove this account’s transactions first.");
      return { ...book, accounts: accounts.filter((a) => a.id !== action.id) };
    case "save":
      for (const t of action.records) {
        const old = transactions.get(t.id);
        if (!!old !== !!action.edit)
          throw Error("This transaction changed. Reload and try again.");
        if (old) post(old, -1);
        post(t, 1);
        transactions.set(t.id, t);
      }
      break;
    case "delete":
    case "review": {
      const t = transactions.get(action.id);
      if (!t) throw Error("Transaction no longer exists.");
      if (action.kind === "delete") {
        post(t, -1);
        transactions.delete(t.id);
      } else transactions.set(t.id, { ...t, reviewed: action.reviewed });
      break;
    }
  }
  if (accounts.some((a) => Math.abs(a.balanceCents) > 2147483647))
    throw Error("Account balance exceeds the database limit.");
  return {
    ...book,
    accounts,
    transactions: sorted([...transactions.values()]),
  };
}
