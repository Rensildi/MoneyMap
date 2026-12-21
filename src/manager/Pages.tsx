import { useMemo, useState } from "react";
import {
  ArrowRight,
  ArrowRightLeft,
  ChevronLeft,
  ChevronRight,
  Download,
  Pencil,
  Plus,
  Search,
  Upload,
} from "lucide-react";
import {
  credit,
  inWindow,
  totals,
  report,
  checkDuplicates,
  displayDay,
} from "./ledger";
import { useManager, type Filters } from "./context";
import {
  AccountLine,
  AccountIcon,
  Empty,
  EntryLine,
  Meter,
  Totals,
} from "./common";
import { Metrics, Trend, Breakdown } from "./Charts";
import { exportRows } from "./statement";

export function Overview() {
  const { book, range, today, history, open } = useManager();
  const data = useMemo(() => report(book, range, today), [book, range, today]);
  const accounts = book.accounts;
  return (
    <>
      {!accounts.length && (
        <section className="welcome panel">
          <div>
            <h2>Add your first account</h2>
            <p>
              Start with a bank account, a credit card or cash. Then record
              transactions or import a statement.
            </p>
          </div>
          <button className="primary" onClick={() => open({ name: "account" })}>
            <Plus />
            Add account
          </button>
        </section>
      )}
      <Metrics data={data} />
      <div className="dashboard-grid">
        <Trend data={data} />
        <Breakdown data={data} />
        <section className="panel recent">
          <div className="spread panel-header">
            <h2>Recent transactions</h2>
            <button className="link" onClick={() => history({ period: true })}>
              View all <ArrowRight />
            </button>
          </div>
          {data.rows.length ? (
            data.rows.slice(0, 5).map((t) => <EntryLine key={t.id} t={t} />)
          ) : (
            <Empty
              title="No transactions in this period"
              action={
                <button className="link" onClick={() => history()}>
                  See all dates <ArrowRight />
                </button>
              }
            />
          )}
        </section>
        <section className="panel my-accounts">
          <div className="spread panel-header">
            <h2>{range.end < today ? "Current accounts" : "Accounts"}</h2>
            <a href="#/accounts" className="link">
              View all <ArrowRight />
            </a>
          </div>
          {accounts.length ? (
            accounts.slice(0, 5).map((a) => <AccountLine key={a.id} a={a} />)
          ) : (
            <Empty
              title="No accounts yet"
              action={
                <button
                  className="link"
                  onClick={() => open({ name: "account" })}
                >
                  <Plus />
                  Add account
                </button>
              }
            />
          )}
        </section>
      </div>
    </>
  );
}

export function Accounts() {
  const { book, money, open, today, history } = useManager();
  const assets = book.accounts.reduce(
    (s, a) => s + Math.max(0, a.balanceCents),
    0,
  );
  const debt = book.accounts.reduce(
    (s, a) => s - Math.min(0, a.balanceCents),
    0,
  );
  return (
    <>
      <div className="panel totals">
        <span>
          Assets <strong>{money(assets)}</strong>
        </span>
        <span>
          Debt <strong>{money(debt)}</strong>
        </span>
        <span>
          Total balance <strong>{money(assets - debt)}</strong>
        </span>
      </div>
      {book.accounts.length ? (
        <div className="account-grid">
          {book.accounts.map((a) => {
            const card = a.type === "credit_card";
            const { used, remaining, spent } = credit(
              a,
              book.transactions,
              today,
            );
            const tx = book.transactions.filter(
              (t) => t.accountId === a.id || t.transferAccountId === a.id,
            );
            return (
              <section key={a.id} className="panel account-card">
                <div className="spread">
                  <div className="flex-row">
                    <AccountIcon account={a} />
                    <div>
                      <h2>{a.name}</h2>
                      <small className="capitalize">
                        {a.type.replace("_", " ")}
                      </small>
                    </div>
                  </div>
                  <button
                    className="secondary small-btn"
                    onClick={() => open({ name: "account", account: a })}
                  >
                    <Pencil />
                    Edit
                  </button>
                </div>
                <div className="big-money">
                  {money(card ? Math.abs(a.balanceCents) : a.balanceCents)}
                  <small>
                    {card
                      ? a.balanceCents > 0
                        ? "credit balance"
                        : "owed"
                      : "current balance"}
                  </small>
                </div>
                {card &&
                  (a.creditLimitCents ? (
                    <div className="limit-block">
                      <div className="spread">
                        <span>
                          {money(a.creditLimitCents)} credit limit ·{" "}
                          {Math.round((used / a.creditLimitCents) * 100)}% used
                        </span>
                        <strong className={remaining! < 0 ? "negative" : ""}>
                          {money(Math.abs(remaining!))}{" "}
                          {remaining! < 0 ? "over limit" : "available"}
                        </strong>
                      </div>
                      <Meter used={used} limit={a.creditLimitCents} />
                    </div>
                  ) : (
                    <button
                      className="link"
                      onClick={() => open({ name: "account", account: a })}
                    >
                      Set a credit limit
                    </button>
                  ))}
                {card && (
                  <div className="limit-block">
                    <div className="spread">
                      <span>Spent this month</span>
                      <strong
                        className={
                          a.monthlyLimitCents && spent > a.monthlyLimitCents
                            ? "negative"
                            : ""
                        }
                      >
                        {money(spent)}
                        {a.monthlyLimitCents
                          ? " / " + money(a.monthlyLimitCents)
                          : ""}
                      </strong>
                    </div>
                    {a.monthlyLimitCents && (
                      <Meter used={spent} limit={a.monthlyLimitCents} />
                    )}
                  </div>
                )}
                {!card && (
                  <p>
                    {tx.length
                      ? tx.length +
                        " transactions · Last activity " +
                        displayDay(tx[0].transactionDate, {
                          month: "short",
                          day: "numeric",
                          year: "numeric",
                        })
                      : "No transactions recorded"}
                  </p>
                )}
                <div className="spread account-actions">
                  <button
                    className="link"
                    onClick={() => history({ account: a.id })}
                  >
                    Transactions <ArrowRight />
                  </button>
                  {card && book.accounts.length > 1 ? (
                    <button
                      className="secondary small-btn"
                      onClick={() => open({ name: "entry", to: a.id })}
                    >
                      <ArrowRightLeft />
                      Record payment
                    </button>
                  ) : (
                    <button
                      className="secondary small-btn"
                      onClick={() => open({ name: "entry", from: a.id })}
                    >
                      <Plus />
                      Add transaction
                    </button>
                  )}
                </div>
              </section>
            );
          })}
        </div>
      ) : (
        <section className="panel">
          <Empty
            title="Start with an account"
            caption="Enter the balance before the first transaction you want to track."
            action={
              <button
                className="primary"
                onClick={() => open({ name: "account" })}
              >
                <Plus />
                Add account
              </button>
            }
          />
        </section>
      )}
    </>
  );
}

export function History({
  initial,
  allDates,
  resetDates,
}: {
  initial: Filters;
  allDates: boolean;
  resetDates: () => void;
}) {
  const { book, range, save, saving, open } = useManager();
  const [filters, set] = useState<Filters>(initial);
  const [lastRange, remember] = useState({ range, allDates });
  const [query, setQuery] = useState("");
  const [page, setPage] = useState(0);
  if (lastRange.range !== range || lastRange.allDates !== allDates) {
    remember({ range, allDates });
    setPage(0);
  }
  const [error, setError] = useState("");
  const duplicate = useMemo(() => checkDuplicates(book.transactions), [book]);
  const list = useMemo(() => {
    const tx = !allDates
      ? inWindow(book.transactions, range)
      : book.transactions;
    const accounts = new Map(book.accounts.map((a) => [a.id, a.name]));
    const categories = new Map(book.categories.map((c) => [c.id, c.name]));
    return tx.filter(
      (t) =>
        (!filters.account ||
          [t.accountId, t.transferAccountId].includes(filters.account)) &&
        (!filters.type || t.type === filters.type) &&
        (!filters.category ||
          (t.type !== "transfer" &&
            filters.category.split(",").includes(t.categoryId || "none"))) &&
        (!filters.review ||
          (filters.review === "duplicates"
            ? duplicate.has(t.id)
            : filters.review === "checked"
              ? t.reviewed
              : !t.reviewed)) &&
        [
          t.merchant,
          t.notes,
          accounts.get(t.accountId),
          accounts.get(t.transferAccountId || ""),
          categories.get(t.categoryId || ""),
          t.type,
          (t.amountCents / 100).toFixed(2),
        ]
          .join(" ")
          .toLowerCase()
          .includes(query.trim().toLowerCase()),
    );
  }, [filters, book, range, query, duplicate, allDates]);
  const size = 30;
  const last = Math.max(0, Math.ceil(list.length / size) - 1);
  const current = Math.min(last, page);
  function update(values: Filters) {
    set({ ...filters, ...values });
    setPage(0);
  }
  return (
    <section className="panel ledger">
      <div className="spread tools">
        <label className="search">
          <Search size={18} />
          <input
            placeholder="Search transactions"
            aria-label="Search transactions"
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setPage(0);
            }}
          />
        </label>
        <div className="flex-row">
          <button
            className="secondary"
            disabled={!book.accounts.length}
            title={
              book.accounts.length ? "Import statement" : "Add an account first"
            }
            onClick={() => open({ name: "import" })}
          >
            <Upload />
            Import CSV
          </button>
          <button
            className="secondary"
            disabled={!list.length}
            onClick={() => exportRows(list, book)}
          >
            <Download />
            Export
          </button>
        </div>
      </div>
      <div className="filters">
        <select
          aria-label="Filter account"
          value={filters.account ?? ""}
          onChange={(e) => update({ account: e.target.value })}
        >
          <option value="">All accounts</option>
          {book.accounts.map((a) => (
            <option value={a.id} key={a.id}>
              {a.name}
            </option>
          ))}
        </select>
        <select
          aria-label="Filter type"
          value={filters.type ?? ""}
          onChange={(e) => update({ type: e.target.value, category: "" })}
        >
          <option value="">All types</option>
          <option value="income">Income</option>
          <option value="expense">Expense</option>
          <option value="transfer">Transfer</option>
        </select>
        <select
          disabled={filters.type === "transfer"}
          aria-label="Filter category"
          value={filters.category ?? ""}
          onChange={(e) => update({ category: e.target.value })}
        >
          <option value="">All categories</option>
          {filters.category?.includes(",") && (
            <option value={filters.category}>Other categories</option>
          )}
          {book.categories
            .filter((c) => !filters.type || filters.type === c.type)
            .map((c) => (
              <option value={c.id} key={c.id}>
                {c.name}
              </option>
            ))}
          <option value="none">Uncategorized</option>
        </select>
        <select
          aria-label="Filter review"
          value={filters.review ?? ""}
          onChange={(e) => update({ review: e.target.value })}
        >
          <option value="">All statuses</option>
          <option value="pending">Unreviewed</option>
          <option value="checked">Reviewed</option>
          <option value="duplicates">Possible duplicates</option>
        </select>
        <button
          className="link"
          onClick={() => {
            set({});
            setQuery("");
            setPage(0);
            resetDates();
          }}
        >
          Reset
        </button>
      </div>
      <Totals {...totals(list)} />
      <div className="spread count">
        <strong>
          {list.length} transaction{list.length === 1 ? "" : "s"}
        </strong>
        <small>Check a row to mark it reviewed.</small>
      </div>
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      {list.length ? (
        list.slice(current * size, (current + 1) * size).map((t) => (
          <EntryLine
            t={t}
            key={t.id}
            full
            duplicate={duplicate.has(t.id)}
            review={() => {
              if (!saving) {
                setError("");
                save({ kind: "review", id: t.id, reviewed: !t.reviewed }).catch(
                  (err) => setError(err.message),
                );
              }
            }}
          />
        ))
      ) : (
        <Empty
          title="No matching transactions"
          caption="Change your filters or add a transaction."
        />
      )}
      {last > 0 && (
        <div className="pages">
          <button
            aria-label="Previous page"
            disabled={!current}
            onClick={() => setPage(current - 1)}
          >
            <ChevronLeft />
          </button>
          Page {current + 1} of {last + 1}
          <button
            aria-label="Next page"
            disabled={current === last}
            onClick={() => setPage(current + 1)}
          >
            <ChevronRight />
          </button>
        </div>
      )}
    </section>
  );
}
