import {
  useEffect,
  useRef,
  useState,
  type FormEvent,
  type ReactNode,
} from "react";
import { LogOut, Trash2, X } from "lucide-react";
import type { Account, AccountType } from "../types/account";
import type { CurrencyCode } from "../types/settings";
import type { Transaction, TransactionType } from "../types/transaction";
import { useManager, type Popup } from "./context";
import { cents, credit, checkDuplicates, localDay, windowFor } from "./ledger";
import { changeMode, message } from "./store";
import { statement } from "./statement";

const units = (value?: number) =>
  value == null ? "" : (value / 100).toFixed(2);
const field = (data: FormData, key: string) =>
  String(data.get(key) ?? "").trim();
function Form({
  title,
  submit,
  label,
  children,
  remove,
  disabled = false,
}: {
  title: string;
  submit: (data: FormData) => Promise<void> | void;
  label: string;
  children: ReactNode;
  remove?: () => Promise<void>;
  disabled?: boolean;
}) {
  const { saving, open } = useManager();
  const [error, setError] = useState("");
  const [confirm, setConfirm] = useState(false);
  const [pending, setPending] = useState(false);
  async function handle(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (saving || pending) return;
    setPending(true);
    setError("");
    try {
      if (confirm && remove) await remove();
      else await submit(new FormData(e.currentTarget));
      open(null);
    } catch (err) {
      setError(message(err));
      setConfirm(false);
    } finally {
      setPending(false);
    }
  }
  return (
    <form onSubmit={handle}>
      <div className="spread modal-title">
        <h2 id="dialog-title">{confirm ? "Confirm deletion" : title}</h2>
        <button
          type="button"
          className="icon-btn"
          disabled={saving}
          aria-label="Close"
          onClick={() => open(null)}
        >
          <X />
        </button>
      </div>
      <fieldset disabled={confirm} hidden={confirm}>
        {children}
      </fieldset>
      {confirm && (
        <p>
          This will permanently remove this{" "}
          {title.toLowerCase().replace("edit ", "")}. Any related balance
          changes will be reversed.
        </p>
      )}
      {error && (
        <p role="alert" className="error">
          {error}
        </p>
      )}
      <div className="actions">
        {remove && !confirm && (
          <button
            className="remove"
            type="button"
            onClick={() => setConfirm(true)}
          >
            <Trash2 />
            Delete
          </button>
        )}
        <button
          className="secondary"
          type="button"
          disabled={saving}
          onClick={() => (confirm ? setConfirm(false) : open(null))}
        >
          Cancel
        </button>
        <button
          className={confirm ? "primary red" : "primary"}
          disabled={pending || saving || (!confirm && disabled)}
        >
          {pending ? "Saving…" : confirm ? "Delete" : label}
        </button>
      </div>
    </form>
  );
}
function AccountForm({ account: a }: { account?: Account }) {
  const { save, book } = useManager();
  const [kind, setKind] = useState<AccountType>(a?.type ?? "checking");
  const card = kind === "credit_card";
  const debt = card || kind === "loan";
  const balance = a ? a.balanceCents * (debt ? -1 : 1) : 0;
  const submit = async (data: FormData) => {
    const limit = field(data, "limit"),
      cap = field(data, "cap");
    const record: Account = {
      id: a?.id ?? crypto.randomUUID(),
      name: field(data, "name"),
      type: kind,
      balanceCents:
        cents(field(data, "balance") || "0", true) * (debt ? -1 : 1),
      creditLimitCents: card && limit ? cents(limit) : undefined,
      monthlyLimitCents: card && cap ? cents(cap) : undefined,
    };
    await save({ kind: "account", record, original: a });
  };
  return (
    <Form
      title={a ? "Edit account" : "Add account"}
      label={a ? "Save changes" : "Add account"}
      submit={submit}
      remove={a ? () => save({ kind: "deleteAccount", id: a.id }) : undefined}
    >
      <label>
        Account name
        <input
          name="name"
          defaultValue={a?.name}
          required
          maxLength={100}
          placeholder="e.g. Main checking"
        />
      </label>
      <label>
        Account type
        <select
          value={kind}
          onChange={(e) => setKind(e.target.value as AccountType)}
        >
          {[
            "checking",
            "savings",
            "credit_card",
            "cash",
            "investment",
            "loan",
          ].map((t) => (
            <option key={t} value={t}>
              {t[0].toUpperCase() + t.slice(1).replace("_", " ")}
            </option>
          ))}
        </select>
      </label>
      <label>
        {debt ? "Amount owed" : a ? "Current balance" : "Opening balance"} (
        {book.currency})
        <input
          key={debt ? "debt" : "asset"}
          name="balance"
          defaultValue={a ? units(balance) : ""}
          inputMode="decimal"
          placeholder="0.00"
        />
      </label>
      <p>
        {debt
          ? "Enter debt as a positive amount. Use a minus sign for an overpayment. "
          : null}
        {a
          ? "Changing the balance adjusts the starting balance for every period."
          : "Enter the balance before any transactions you plan to add or import."}
      </p>
      {card && (
        <>
          <label>
            Credit limit
            <input
              name="limit"
              required
              inputMode="decimal"
              defaultValue={units(a?.creditLimitCents)}
              placeholder="5000.00"
            />
          </label>
          <label>
            Monthly spending cap (optional)
            <input
              name="cap"
              inputMode="decimal"
              defaultValue={units(a?.monthlyLimitCents)}
              placeholder="1000.00"
            />
          </label>
          <p>
            The credit limit tracks what you owe. The monthly cap tracks
            purchases, even after a payment.
          </p>
        </>
      )}
    </Form>
  );
}
function EntryForm({ entry: t, from, to }: Extract<Popup, { name: "entry" }>) {
  const { book, today, range, save, history, money } = useManager();
  const [kind, setKind] = useState<TransactionType>(
    t?.type ?? (to ? "transfer" : "expense"),
  );
  const [source, setSource] = useState(
    t?.accountId ?? from ?? book.accounts.find((a) => a.id !== to)!.id,
  );
  const [dest, setDest] = useState(t?.transferAccountId ?? to ?? "");
  const [amount, setAmount] = useState(units(t?.amountCents));
  const [date, setDate] = useState(
    t?.transactionDate ??
      (location.hash === "#/accounts" ||
      location.hash === "#/transactions" ||
      (today >= range.start && today <= range.end)
        ? today
        : range.end),
  );
  const [merchant, setMerchant] = useState(
    t?.merchant ?? (to ? "Card payment" : ""),
  );
  const transfer = kind === "transfer";
  const current = book.accounts.find((a) => a.id === source)!;
  const card = current.type === "credit_card";
  const options = book.accounts.filter((a) => a.id !== source);
  const target = options.find((a) => a.id === dest) ?? options[0];
  let value: number;
  try {
    value = cents(amount);
  } catch {
    value = 0;
  }
  const draft: Transaction = {
    id: t?.id ?? "draft",
    type: kind,
    accountId: source,
    transferAccountId: transfer ? target?.id : undefined,
    amountCents: value,
    transactionDate: date,
    merchant: merchant.trim() || undefined,
    createdAt: t?.createdAt ?? "",
  };
  const remaining = book.transactions.filter((row) => row.id !== t?.id);
  const duplicate =
    value > 0 && checkDuplicates([...remaining, draft]).has(draft.id);
  const original = t
    ? (t.accountId === source
        ? t.type === "income"
          ? 1
          : -1
        : t.transferAccountId === source
          ? 1
          : 0) * t.amountCents
    : 0;
  const projected =
    current.balanceCents - original + (kind === "income" ? value : -value);
  const stats =
    card && date
      ? credit(
          { ...current, balanceCents: projected },
          [...remaining, draft],
          date,
        )
      : null;
  const submit = async (data: FormData) => {
    const record = {
      ...draft,
      id: t?.id ?? crypto.randomUUID(),
      createdAt: t?.createdAt ?? new Date().toISOString(),
      amountCents: cents(amount),
      categoryId: transfer ? undefined : field(data, "category") || undefined,
      notes: field(data, "notes") || undefined,
      reviewed: data.has("reviewed"),
    };
    await save({ kind: "save", records: [record], edit: !!t });
    if (!t && (date < range.start || date > range.end))
      history({ account: source });
  };
  return (
    <Form
      title={t ? "Edit transaction" : "Add transaction"}
      label={t ? "Save changes" : "Add transaction"}
      submit={submit}
      remove={t ? () => save({ kind: "delete", id: t.id }) : undefined}
      disabled={transfer && !target}
    >
      <div className="segmented">
        {(["expense", "income", "transfer"] as const).map((k) => (
          <button
            key={k}
            type="button"
            aria-pressed={kind === k}
            onClick={() => setKind(k)}
          >
            {k}
          </button>
        ))}
      </div>
      <div className="pair">
        <label>
          Amount ({book.currency})
          <input
            value={amount}
            onChange={(e) => setAmount(e.target.value)}
            required
            placeholder="0.00"
            inputMode="decimal"
          />
        </label>
        <label>
          Date
          <input
            type="date"
            value={date}
            min="1900-01-01"
            max={today}
            required
            onChange={(e) => setDate(e.target.value)}
          />
        </label>
      </div>
      <label>
        Description
        <input
          value={merchant}
          onChange={(e) => setMerchant(e.target.value)}
          maxLength={200}
          placeholder={
            transfer
              ? "e.g. Credit card payment"
              : kind === "income"
                ? "e.g. Paycheck"
                : "e.g. Grocery store"
          }
        />
      </label>
      <div className="pair">
        <label>
          {transfer ? "From" : "Account"}
          <select value={source} onChange={(e) => setSource(e.target.value)}>
            {book.accounts.map((a) => (
              <option key={a.id} value={a.id}>
                {a.name}
              </option>
            ))}
          </select>
        </label>
        {transfer ? (
          <label>
            To
            <select
              value={target?.id ?? ""}
              onChange={(e) => setDest(e.target.value)}
              required
            >
              {options.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.name}
                </option>
              ))}
            </select>
          </label>
        ) : (
          <label>
            Category
            <select
              name="category"
              key={kind}
              defaultValue={t?.type === kind ? (t.categoryId ?? "") : ""}
            >
              <option value="">Uncategorized</option>
              {book.categories
                .filter((c) => c.type === kind)
                .map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
            </select>
          </label>
        )}
      </div>
      {transfer && (
        <p>
          {!target
            ? "Add a second account to record a transfer."
            : "Use transfers for card payments. They move money between accounts and stay out of income and expenses."}
        </p>
      )}
      {stats && stats.remaining != null && stats.remaining < 0 && (
        <p className="warning">
          This puts the card {money(-stats.remaining)} over its credit limit.
        </p>
      )}
      {stats &&
        current.monthlyLimitCents &&
        stats.spent > current.monthlyLimitCents && (
          <p className="warning">
            Monthly spending exceeds the cap by{" "}
            {money(stats.spent - current.monthlyLimitCents)}.
          </p>
        )}
      {duplicate && (
        <p className="warning">
          Possible duplicate. An entry already matches this amount, account,
          date and description.
        </p>
      )}
      <label>
        Notes (optional)
        <input name="notes" defaultValue={t?.notes} />
      </label>
      <label className="check">
        <input type="checkbox" name="reviewed" defaultChecked={t?.reviewed} />
        Reviewed
      </label>
    </Form>
  );
}
function Settings() {
  const { source, book, save, open } = useManager();
  return (
    <Form
      title="Settings"
      label="Save settings"
      submit={async (data) => {
        const cap = field(data, "budget");
        await save({
          kind: "settings",
          currency: field(data, "currency") as CurrencyCode,
          monthlyBudget: cap ? cents(cap) : undefined,
        });
      }}
    >
      <label>
        Monthly budget
        <input
          inputMode="decimal"
          name="budget"
          defaultValue={units(book.monthlyBudget)}
          placeholder="No limit"
        />
      </label>
      <p>
        This target applies to total expenses each month. Leave blank to remove
        it.
      </p>
      <label>
        Display currency
        <select name="currency" defaultValue={book.currency}>
          {["USD", "EUR", "GBP", "CAD", "ALL"].map((c) => (
            <option key={c}>{c}</option>
          ))}
        </select>
      </label>
      <p>Changing the currency changes labels only. Amounts stay the same.</p>
      {source.mode === "cloud" ? (
        <>
          <div className="more">
            <h3>More tools</h3>
            {["Budget", "Bills", "Goals"].map((tool) => (
              <a
                key={tool}
                href={"#/" + tool.toLowerCase()}
                onClick={() => open(null)}
              >
                {tool === "Budget" ? "Category budgets" : tool}
              </a>
            ))}
          </div>
          <p>{source.email}</p>
          <button
            className="link"
            type="button"
            onClick={() => void source.signOut()}
          >
            <LogOut />
            Sign out
          </button>
        </>
      ) : (
        <>
          <p>
            {source.mode === "demo"
              ? "You’re using example accounts. Your own accounts are kept separate."
              : "Your data is saved in this browser only. Clearing browser storage can erase it. Export transactions before changing devices."}
          </p>
          <button
            type="button"
            className="link"
            onClick={() =>
              source.mode === "demo"
                ? open({ name: "start" })
                : changeMode("demo")
            }
          >
            {source.mode === "demo" ? "Use my own data" : "View demo"}
          </button>
        </>
      )}
    </Form>
  );
}
function Import() {
  const { book, save, history, money, today } = useManager();
  const [account, setAccount] = useState(book.accounts[0].id);
  const [reverse, setReverse] = useState(false);
  const [csv, setCsv] = useState("");
  const [error, setError] = useState("");
  const [rows, setRows] = useState<ReturnType<typeof statement>>([]);
  const [checked, setChecked] = useState<Set<string>>(new Set());
  function preview(input: string, id: string, flip: boolean) {
    setError("");
    setRows([]);
    setChecked(new Set());
    if (!input) return;
    try {
      const list = statement(input, book, id, flip);
      if (list.some((r) => r.t.transactionDate > today))
        throw Error(
          "Remove future-dated entries from the statement and try again.",
        );
      setRows(list);
      setChecked(
        new Set(
          list.filter((r) => !r.duplicate && !r.payment).map((r) => r.t.id),
        ),
      );
    } catch (err) {
      setError(message(err));
    }
  }
  const chosen = rows.filter((r) => checked.has(r.t.id)).map((r) => r.t);
  const delta = chosen.reduce(
    (s, t) => s + t.amountCents * (t.type === "income" ? 1 : -1),
    0,
  );
  return (
    <Form
      title="Import transactions"
      label={"Import " + chosen.length}
      disabled={!chosen.length}
      submit={async () => {
        await save({ kind: "save", records: chosen });
        history({ account });
      }}
    >
      <label>
        Account
        <select
          value={account}
          onChange={(e) => {
            setAccount(e.target.value);
            preview(csv, e.target.value, reverse);
          }}
        >
          {book.accounts.map((a) => (
            <option key={a.id} value={a.id}>
              {a.name}
            </option>
          ))}
        </select>
      </label>
      <label>
        Statement CSV
        <input
          type="file"
          accept=".csv,text/csv"
          onChange={async (e) => {
            const data = (await e.target.files?.[0]?.text()) ?? "";
            setCsv(data);
            preview(data, account, reverse);
          }}
        />
      </label>
      <p>
        Use Date, Description and Amount columns. Expenses are negative by
        default. Use YYYY-MM-DD or MM/DD/YYYY dates.
      </p>
      <label className="check">
        <input
          type="checkbox"
          checked={reverse}
          onChange={(e) => {
            setReverse(e.target.checked);
            preview(csv, account, e.target.checked);
          }}
        />
        My statement lists expenses as positive
      </label>
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      {rows.length > 0 && (
        <>
          <p>
            Check the signs before importing. Possible duplicates and transfers
            start unchecked. Record card payments as transfers separately.
          </p>
          <div className="preview">
            {rows.map(({ t, duplicate, payment }) => (
              <label key={t.id} className="check">
                <input
                  type="checkbox"
                  checked={checked.has(t.id)}
                  onChange={() => {
                    const next = new Set(checked);
                    if (next.has(t.id)) next.delete(t.id);
                    else next.add(t.id);
                    setChecked(next);
                  }}
                />
                <span>
                  {t.merchant}
                  <small>
                    {t.transactionDate}{" "}
                    {duplicate
                      ? " · Possible duplicate"
                      : payment
                        ? " · Possible transfer"
                        : ""}
                  </small>
                </span>
                <strong>
                  {money(t.amountCents * (t.type === "income" ? 1 : -1))}
                </strong>
              </label>
            ))}
          </div>
          <strong>Balance change {money(delta)}</strong>
        </>
      )}
    </Form>
  );
}
export function Dialog({ popup }: { popup: Popup }) {
  const { open, saving, jump, anchor, range, today } = useManager();
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const el = ref.current!;
    el.showModal();
    return () => el.close();
  }, []);
  return (
    <dialog
      ref={ref}
      aria-labelledby="dialog-title"
      onCancel={(e) => {
        e.preventDefault();
        if (!saving) open(null);
      }}
      onClick={(e) => {
        if (e.target === ref.current && !saving) open(null);
      }}
    >
      {popup.name === "account" ? (
        <AccountForm account={popup.account} />
      ) : popup.name === "entry" ? (
        <EntryForm {...popup} />
      ) : popup.name === "import" ? (
        <Import />
      ) : popup.name === "settings" ? (
        <Settings />
      ) : popup.name === "start" ? (
        <Form
          title="Use my own data"
          label="Open my budget"
          submit={() => changeMode("local")}
        >
          <p>
            Switch to your personal budget in this browser. Example accounts
            stay in the demo, which you can reopen from Settings.
          </p>
          <p>
            Local changes stay on this device. Clearing browser storage removes
            them.
          </p>
        </Form>
      ) : (
        <Form
          title="Choose a date"
          label="Go to date"
          submit={(d) => jump(field(d, "date"))}
        >
          <label>
            Show the {range.period} containing
            <input
              name="date"
              type="date"
              defaultValue={anchor}
              min="1900-01-01"
              max={localDay()}
              required
            />
          </label>
          <button
            className="link"
            type="button"
            onClick={() => {
              jump(today);
              open(null);
            }}
          >
            Go to {windowFor(today, range.period).label}
          </button>
        </Form>
      )}
    </dialog>
  );
}
