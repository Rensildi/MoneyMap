import test from "node:test";
import assert from "node:assert/strict";
import {
  applyChange,
  cents,
  checkDuplicates,
  credit,
  inWindow,
  localDay,
  report,
  shift,
  totals,
  windowFor,
} from "../src/manager/ledger.ts";
import { statement } from "../src/manager/statement.ts";

const book = {
  currency: "USD",
  accounts: [
    { id: "a", name: "Bank", type: "checking", balanceCents: 100000 },
    {
      id: "c",
      type: "credit_card",
      name: "Card",
      balanceCents: -10000,
      creditLimitCents: 15000,
    },
  ],
  transactions: [],
  categories: [],
};
const tx = {
  id: "id",
  accountId: "c",
  transactionDate: "2026-12-20",
  type: "expense",
  amountCents: 7525,
  createdAt: "2026-12-20T15:00:00Z",
  merchant: "Store",
};
const payment = {
  ...tx,
  id: "pay",
  accountId: "a",
  transferAccountId: "c",
  type: "transfer",
  amountCents: 5000,
};
const add = (b, ...records) => applyChange(b, { kind: "save", records });
test("Calendar ranges are local, Monday-based, and handle leap years and DST", () => {
  assert.equal(localDay(new Date(2024, 1, 29, 23, 59)), "2024-02-29");
  assert.equal(shift("2024-01-31", "month", 1), "2024-02-29");
  assert.equal(shift("2024-02-29", "year", 1), "2025-02-28");
  assert.equal(windowFor("2027-01-03", "week").start, "2026-12-28");
  assert.equal(windowFor("2026-03-08", "week").end, "2026-03-08");
  assert.equal(windowFor("2026-12-20", "year").end, "2026-12-31");
  assert.equal(windowFor("2026-12-20", "day").end, "2026-12-20");
  assert.equal(shift("2026-11-01", "day", 1), "2026-11-02");
});
test("Money is stored in cents and rejects malformed input", () => {
  assert.equal(cents("1.01"), 101);
  assert.equal(cents("1,000.20"), 100020);
  assert.equal(cents(".08"), 8);
  assert.equal(cents("-0.10", true), -10);
  for (const s of ["-5", "0", "", "3x4", "1.001", "2..15", "21474836.48"])
    assert.throws(() => cents(s));
});
test("Payments restore card availability without reducing purchases or counting twice", () => {
  const charged = add(book, tx);
  assert.equal(
    credit(charged.accounts[1], charged.transactions, tx.transactionDate)
      .remaining,
    -2525,
  );
  const paid = add(charged, payment);
  assert.deepEqual(
    credit(paid.accounts[1], paid.transactions, tx.transactionDate),
    { used: 12525, remaining: 2475, spent: 7525 },
  );
  assert.equal(
    credit(paid.accounts[1], paid.transactions, "2027-01-01").spent,
    0,
  );
  assert.deepEqual(totals(paid.transactions), {
    income: 0,
    expense: 7525,
    net: -7525,
  });
  assert.equal(paid.accounts[0].balanceCents, 95000);
  assert.equal(book.accounts[0].balanceCents, 100000);
  assert.throws(() => applyChange(paid, { kind: "deleteAccount", id: "c" }));
  assert.throws(() => add(book, { ...payment, transferAccountId: "a" }));
});
test("Changing a transfer to income and deleting it undoes both legs", () => {
  const paid = add(book, payment);
  const edited = applyChange(paid, {
    kind: "save",
    edit: true,
    records: [{ ...tx, id: payment.id, type: "income" }],
  });
  assert.deepEqual(
    edited.accounts.map((a) => a.balanceCents),
    [100000, -2475],
  );
  assert.deepEqual(applyChange(edited, { kind: "delete", id: "pay" }), book);
});
test("Closing balances undo later rows and all period totals include both boundaries", () => {
  const all = add(
    book,
    tx,
    payment,
    {
      ...tx,
      id: "prev",
      transactionDate: "2026-11-30",
      type: "income",
      amountCents: 2000,
    },
    { ...tx, id: "next", transactionDate: "2027-01-01" },
  );
  for (const period of ["day", "week", "month", "year"]) {
    const r = report(all, windowFor("2026-12-20", period), "2027-01-02");
    assert.equal(r.closing, 84475);
    assert.equal(r.points.at(-1).balance, r.closing);
    assert.equal(r.expense, 7525);
    assert.equal(r.income, period === "year" ? 2000 : 0);
  }
  assert.equal(
    inWindow(all.transactions, windowFor("2026-11-01", "month")).length,
    1,
  );
});
test("Review status never changes totals. Matching purchases are flagged, not deleted", () => {
  const same = { ...tx, id: "twin", merchant: " STORE " };
  const rows = add(book, tx, same);
  const reviewed = applyChange(rows, {
    kind: "review",
    id: "id",
    reviewed: true,
  });
  assert.equal(checkDuplicates(reviewed.transactions).size, 2);
  assert.equal(totals(reviewed.transactions).expense, 15050);
  assert.deepEqual(rows.accounts, reviewed.accounts);
});
test("CSV handles quotes, dates, sign conventions, likely transfers and duplicate rows", () => {
  const input =
    'Date,Description,Amount\n12/20/2026,Store,-75.25\n2026-12-19,"Co, LLC","1,200.25"\n2026-11-30,Card payment,50';
  const rows = statement(input, add(book, tx), "c", false);
  assert.ok(rows[0].duplicate);
  assert.equal(rows[1].t.amountCents, 120025);
  assert.ok(rows[2].payment);
  assert.equal(statement(input, book, "c", true)[1].t.type, "expense");
  assert.throws(() =>
    statement(input.replace("12/20/2026", "02/31/2026"), book, "c", false),
  );
  assert.throws(() =>
    statement(input.replace("Amount", "Balance"), book, "c", false),
  );
});
