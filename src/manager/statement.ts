import Papa from "papaparse";
import { cents, checkDuplicates, dateOf, localDay } from "./ledger.ts";
import type { Ledger } from "./ledger.ts";
import type { Transaction } from "../types/transaction.ts";

function day(input: string) {
  const parsed = input.trim().match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{4})$/);
  const iso = parsed
    ? parsed[3] +
      "-" +
      parsed[1].padStart(2, "0") +
      "-" +
      parsed[2].padStart(2, "0")
    : input.trim();
  if (!/^\d{4}-\d\d-\d\d$/.test(iso) || localDay(dateOf(iso)) !== iso)
    throw Error("Use YYYY-MM-DD or MM/DD/YYYY.");
  return iso;
}

export function statement(
  text: string,
  book: Ledger,
  accountId: string,
  reverse: boolean,
) {
  const parsed = Papa.parse<string[]>(text, {
    skipEmptyLines: "greedy",
    delimitersToGuess: [",", ";", "\t"],
  });
  if (parsed.errors.length)
    throw Error("Check the CSV separator and quotation marks.");
  const [header, ...rows] = parsed.data;
  if (!rows.length) throw Error("No data rows found.");
  const cols = header.map((s) => s.trim().toLowerCase());
  const index = (keys: string[]) =>
    keys.map((k) => cols.indexOf(k)).find((i) => i !== -1) ?? -1;
  const date = index([
    "transaction date",
    "date",
    "posted date",
    "posting date",
    "post date",
  ]);
  const name = index(["description", "merchant", "name", "payee", "memo"]);
  const amount = index(["amount", "transaction amount"]);
  const category = index(["category"]);
  const type = index(["type"]);
  if ([date, name, amount].includes(-1))
    throw Error("The CSV needs Date, Description and Amount columns.");
  const records = rows.map((row, i): Transaction => {
    try {
      if (row.length !== header.length)
        throw Error("Column count differs from the header.");
      const raw = row[amount]
        .trim()
        .replace(/\$/g, "")
        .replace(/^\((.+)\)$/, "-$1")
        .replace(/^\+/, "");
      if (raw.includes(",") && !/^-?\d{1,3}(,\d{3})+(\.\d{1,2})?$/.test(raw))
        throw Error("Use a decimal point for cents.");
      const signed = cents(raw.replace(/,/g, ""), true) * (reverse ? -1 : 1);
      if (!signed) throw Error("Zero amount.");
      const kind = signed > 0 ? "income" : "expense";
      const cat = book.categories.find(
        (c) =>
          c.type === kind &&
          c.name.toLowerCase() === row[category]?.trim().toLowerCase(),
      );
      const merchant = row[name].trim();
      if (!merchant) throw Error("Missing description.");
      return {
        id: crypto.randomUUID(),
        type: kind,
        amountCents: Math.abs(signed),
        accountId,
        categoryId: cat?.id,
        merchant,
        transactionDate: day(row[date]),
        createdAt: new Date().toISOString(),
        reviewed: false,
      };
    } catch (e) {
      throw Error("Row " + (i + 2) + ". " + (e as Error).message, { cause: e });
    }
  });
  const duplicates = checkDuplicates([...book.transactions, ...records]);
  return records.map((t, i) => ({
    t,
    duplicate: duplicates.has(t.id),
    payment:
      /\b(transfer|(?:credit )?card payment|auto ?pay(?:ment)?|payment(?: received)?|pmt|thank you)\b/i.test(
        t.merchant + " " + (rows[i][type] || ""),
      ),
  }));
}

export function exportRows(rows: Transaction[], book: Ledger) {
  const csv = Papa.unparse(
    rows.map((t) => ({
      Date: t.transactionDate,
      Description: t.merchant || t.type,
      Amount: (((t.type === "expense" ? -1 : 1) * t.amountCents) / 100).toFixed(
        2,
      ),
      Type: t.type,
      Account: book.accounts.find((a) => a.id === t.accountId)?.name,
      Destination: book.accounts.find((a) => a.id === t.transferAccountId)
        ?.name,
      Category: book.categories.find((c) => c.id === t.categoryId)?.name,
      Notes: t.notes,
      Reviewed: !!t.reviewed,
    })),
    { escapeFormulae: /^[=+@\t\r]|^-(?!\d+\.\d\d$)/ },
  );
  const url = URL.createObjectURL(
    new Blob(["\uFEFF", csv], { type: "text/csv;charset=utf-8" }),
  );
  const link = document.createElement("a");
  link.href = url;
  link.download = "MoneyMap-transactions.csv";
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
}
