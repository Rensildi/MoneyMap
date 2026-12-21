import {
  ArrowRightLeft,
  ArrowDownLeft,
  ArrowUpRight,
  Banknote,
  BriefcaseBusiness,
  Car,
  ChevronRight,
  Coffee,
  CreditCard,
  Dumbbell,
  Fuel,
  House,
  Landmark,
  PiggyBank,
  Receipt,
  ShoppingBag,
  ShoppingCart,
  TrendingUp,
  Utensils,
  Wifi,
  Zap,
  TriangleAlert,
  Wallet,
  Clapperboard,
} from "lucide-react";
import type { Account } from "../types/account";
import type { Transaction } from "../types/transaction";
import { useManager } from "./context";
import { credit, displayDay } from "./ledger";
export function Brand() {
  return (
    <span className="brand">
      <svg viewBox="0 0 40 40" width="36" height="36" aria-hidden="true">
        <path fill="#0a8972" d="M1 10 13 4v26L1 36z" />
        <path fill="#55c9a2" d="M13 4 26 11v25l-13-6z" />
        <path fill="#056151" d="M26 11 38 4v26l-12 6z" />
        <path
          stroke="white"
          strokeLinecap="round"
          strokeLinejoin="round"
          strokeWidth="2.5"
          fill="none"
          d="m6 24 9-9 9 8 9-10"
        />
      </svg>
      MoneyMap
    </span>
  );
}
export function Meter({ used, limit }: { used: number; limit: number }) {
  return (
    <span
      className={
        "meter " + (used > limit ? "over" : used >= 0.8 * limit ? "near" : "")
      }
      role="meter"
      aria-label="Limit used"
      aria-valuemin={0}
      aria-valuemax={limit}
      aria-valuenow={Math.min(limit, used)}
      aria-valuetext={Math.round((used / limit) * 100) + "%"}
    >
      <span style={{ width: Math.min(100, (used / limit) * 100) + "%" }} />
    </span>
  );
}
export function Empty({
  title,
  caption,
  action,
}: {
  title: string;
  caption?: string;
  action?: React.ReactNode;
}) {
  return (
    <div className="empty">
      <strong>{title}</strong>
      {caption && <p>{caption}</p>}
      {action}
    </div>
  );
}
const types = {
  checking: Landmark,
  savings: PiggyBank,
  cash: Banknote,
  credit_card: CreditCard,
  loan: Wallet,
  investment: TrendingUp,
};
export function AccountIcon({ account }: { account: Account }) {
  const Icon = types[account.type];
  const { book } = useManager();
  const order = book.accounts
    .filter((a) => a.type === "credit_card")
    .indexOf(account);
  if (account.type === "credit_card")
    return (
      <span
        className={"plastic " + (order % 2 ? "ocean" : "indigo")}
        aria-hidden="true"
      >
        <i />
        <b />
        <b />
      </span>
    );
  return (
    <span className={"account-icon " + account.type}>
      <Icon size={20} />
    </span>
  );
}
export function AccountLine({ a }: { a: Account }) {
  const { money, open, book, today } = useManager();
  const { used, remaining } = credit(a, book.transactions, today);
  const card = a.type === "credit_card";
  return (
    <button
      className="account-line"
      onClick={() => open({ name: "account", account: a })}
    >
      <AccountIcon account={a} />
      <span className="account-info">
        <span className="spread">
          <strong>{a.name}</strong>
          <strong>{money(a.balanceCents)}</strong>
        </span>
        {card &&
          (a.creditLimitCents ? (
            <>
              <Meter used={used} limit={a.creditLimitCents} />
              <small className={remaining! < 0 ? "negative" : ""}>
                {money(Math.abs(remaining!))}{" "}
                {remaining! < 0 ? "over limit" : "available"} ·{" "}
                {money(a.creditLimitCents)} limit
              </small>
            </>
          ) : (
            <small>Set credit limit</small>
          ))}
      </span>
    </button>
  );
}
function symbol(name: string, t: Transaction) {
  if (t.type === "transfer") return [ArrowRightLeft, "blue"] as const;
  if (t.type === "income") return [BriefcaseBusiness, "mint"] as const;
  if (/grocer/i.test(name)) return [ShoppingCart, "mint"] as const;
  if (/coffee/i.test(name)) return [Coffee, "sand"] as const;
  if (/restaurant/i.test(name)) return [Utensils, "peach"] as const;
  if (/shopping/i.test(name)) return [ShoppingBag, "lilac"] as const;
  if (name === "Gas") return [Fuel, "blue"] as const;
  if (/rent/i.test(name)) return [House, "lilac"] as const;
  if (/car/i.test(name)) return [Car, "blue"] as const;
  if (/home/i.test(name)) return [Zap, "sand"] as const;
  if (/internet/i.test(name)) return [Wifi, "blue"] as const;
  if (/subscription|stream/i.test(name))
    return [Clapperboard, "peach"] as const;
  if (/gym/i.test(name)) return [Dumbbell, "blue"] as const;
  return [Receipt, "gray"] as const;
}
export function EntryLine({
  t,
  full = false,
  duplicate = false,
  review,
}: {
  t: Transaction;
  full?: boolean;
  duplicate?: boolean;
  review?: () => void;
}) {
  const { book, money, open, saving } = useManager();
  const account =
    book.accounts.find((a) => a.id === t.accountId)?.name ?? "Unknown account";
  const to = book.accounts.find((a) => a.id === t.transferAccountId);
  const cat =
    t.type === "transfer"
      ? "Transfer"
      : (book.categories.find((c) => c.id === t.categoryId)?.name ??
        "Uncategorized");
  const name =
    t.merchant || (to?.type === "credit_card" ? "Card payment" : cat);
  const [Icon, tone] = symbol(cat, t);
  const details = account + (to ? " → " + to.name : "");
  const date = displayDay(
    t.transactionDate,
    full ? { month: "short", day: "numeric", year: "numeric" } : undefined,
  );
  return (
    <div className={"entry-line " + (full ? "full" : "")}>
      {review && (
        <input
          type="checkbox"
          aria-label={"Reviewed " + name}
          checked={!!t.reviewed}
          disabled={saving}
          onChange={review}
        />
      )}
      <button
        className="entry"
        onClick={() => open({ name: "entry", entry: t })}
      >
        <span className={"symbol " + tone}>
          <Icon size={18} />
        </span>
        <span className="merchant">
          <strong>{name}</strong>
          <small>
            {full ? details : cat} <span className="mobile-date">· {date}</span>
          </small>
          {duplicate && (
            <small className="duplicate">
              <TriangleAlert size={12} /> Possible duplicate
            </small>
          )}
        </span>
        {full && <span className="cat">{cat}</span>}
        <span className="date">{date}</span>
        <strong className={"amount " + (t.type === "income" ? "positive" : "")}>
          {t.type === "income" ? "+" : t.type === "expense" ? "−" : ""}
          {money(t.amountCents)}
        </strong>
        {full && <ChevronRight size={15} color="var(--muted)" />}
      </button>
    </div>
  );
}
export function Totals({
  income,
  expense,
  net,
}: {
  income: number;
  expense: number;
  net: number;
}) {
  const { money } = useManager();
  return (
    <div className="totals">
      <span>
        <ArrowDownLeft size={16} />
        Income <strong>{money(income)}</strong>
      </span>
      <span>
        <ArrowUpRight size={16} />
        Expenses <strong>{money(expense)}</strong>
      </span>
      <span>
        Net{" "}
        <strong className={net < 0 ? "negative" : "positive"}>
          {money(net)}
        </strong>
      </span>
    </div>
  );
}
