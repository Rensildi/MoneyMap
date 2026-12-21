import { useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowLeftRight,
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  LayoutGrid,
  Plus,
  Settings,
  Wallet,
} from "lucide-react";
import { cloud, incompleteConfig } from "../lib/supabaseClient";
import { AuthProvider, useAuth } from "../hooks/useAuth";
import { ProfileProvider } from "../hooks/useProfile";
import { AuthPage } from "../pages/AuthPage";
import { BillsPage } from "../pages/BillsPage";
import { GoalsPage } from "../pages/GoalsPage";
import { BudgetPage } from "../pages/BudgetPage";
import { formatMoney } from "../lib/formatMoney";
import {
  Context,
  type Filters,
  type Popup,
  useManager,
} from "../manager/context";
import { Brand } from "../manager/common";
import { Accounts, History, Overview } from "../manager/Pages";
import { Dialog } from "../manager/Dialogs";
import {
  localDay,
  shift,
  windowFor,
  type Ledger,
  type Change,
  type Period,
} from "../manager/ledger";
import {
  load,
  localSource,
  commit,
  message,
  type Source,
} from "../manager/store";

const pages = [
  { title: "Overview", url: "/", Icon: LayoutGrid },
  { title: "Transactions", url: "/transactions", Icon: ArrowLeftRight },
  { title: "Accounts", url: "/accounts", Icon: Wallet },
];
const route = () =>
  location.hash.slice(1) ||
  (location.protocol === "file:" ? "/" : location.pathname);
function Header({ path }: { path: string }) {
  const { source, book, open, history } = useManager();
  const account = path === "/accounts" || !book.accounts.length;
  return (
    <header>
      <div className="wrap top">
        <a href="#/" aria-label="MoneyMap overview">
          <Brand />
        </a>
        <nav>
          {pages.map(({ url, title, Icon }) => (
            <a
              key={url}
              href={"#" + url}
              onClick={(e) => {
                if (
                  url === "/transactions" &&
                  !e.ctrlKey &&
                  !e.metaKey &&
                  !e.shiftKey
                ) {
                  e.preventDefault();
                  history();
                }
              }}
              aria-current={path === url ? "page" : undefined}
            >
              <Icon size={17} />
              {title}
            </a>
          ))}
        </nav>
        <div className="right">
          {source.mode === "demo" && (
            <button
              className="demo"
              onClick={() => open({ name: "start" })}
              title="Switch to your own data"
            >
              Demo <ChevronRight size={13} />
            </button>
          )}
          <button
            className="primary"
            onClick={() => open({ name: account ? "account" : "entry" })}
          >
            <Plus />
            <span>Add {account ? "account" : "transaction"}</span>
          </button>
          <button
            className="icon-btn"
            title="Settings"
            aria-label="Settings"
            onClick={() => open({ name: "settings" })}
          >
            <Settings />
          </button>
        </div>
      </div>
    </header>
  );
}
function PeriodBar({
  choose,
  allDates = false,
  showAll,
}: {
  choose: (period: Period) => void;
  allDates?: boolean;
  showAll?: () => void;
}) {
  const { range, today, open, jump, anchor } = useManager();
  return (
    <div className="period-bar">
      <div className="segmented" aria-label="Reporting period">
        {showAll && (
          <button aria-pressed={allDates} onClick={showAll}>
            All
          </button>
        )}
        {(["day", "week", "month", "year"] as const).map((p) => (
          <button
            key={p}
            aria-pressed={!allDates && range.period === p}
            onClick={() => choose(p)}
          >
            {p}
          </button>
        ))}
      </div>
      {!allDates && (
        <div className="date-bar">
          <button
            aria-label={"Previous " + range.period}
            disabled={range.start <= "1900-01-01"}
            onClick={() => jump(shift(anchor, range.period, -1))}
          >
            <ChevronLeft size={17} />
          </button>
          <button onClick={() => open({ name: "date" })}>
            <CalendarDays size={16} />
            {range.label}
          </button>
          <button
            aria-label={"Next " + range.period}
            disabled={range.end >= today}
            onClick={() => {
              const next = shift(anchor, range.period, 1);
              jump(next > today ? today : next);
            }}
          >
            <ChevronRight size={17} />
          </button>
        </div>
      )}
    </div>
  );
}
function Manager({ source }: { source: Source }) {
  const [book, setBook] = useState<Ledger>();
  const [error, setError] = useState("");
  const [page, setPage] = useState(route);
  const [popup, open] = useState<Popup | null>(null);
  const [filters, setFilters] = useState<Filters>({});
  const [revision, setRevision] = useState(0);
  const [allDates, showAllDates] = useState(true);
  const [today, setToday] = useState(() => localDay());
  const [anchor, setAnchor] = useState("");
  const [period, setPeriod] = useState<Period>("month");
  const [saving, setSaving] = useState(false);
  const lock = useRef(false);
  const [notice, setNotice] = useState("");
  const timer = useRef<number | undefined>(undefined);
  const range = useMemo(
    () => windowFor(anchor || today, period),
    [anchor, period, today],
  );
  const jump = (date: string) => setAnchor(date === today ? "" : date);
  const uid = source.mode === "cloud" ? source.userId : source.mode;
  const initialSource = useRef(source);
  useEffect(() => {
    let active = true;
    load(initialSource.current)
      .then((data) => {
        if (active) setBook(data);
      })
      .catch((e) => {
        if (active) setError(message(e));
      });
    const onHash = () => {
      setPage(route());
      open(null);
      window.scrollTo(0, 0);
    };
    const tick = window.setInterval(() => setToday(localDay()), 30000);
    window.addEventListener("hashchange", onHash);
    return () => {
      active = false;
      clearInterval(tick);
      clearTimeout(timer.current);
      window.removeEventListener("hashchange", onHash);
    };
  }, [uid]);
  function history(next: Filters = {}) {
    showAllDates(!next.period);
    setFilters(next);
    setRevision((r) => r + 1);
    location.hash = "#/transactions";
    window.scrollTo(0, 0);
  }
  async function save(action: Change) {
    if (lock.current || !book) throw Error("A change is already being saved.");
    lock.current = true;
    setSaving(true);
    try {
      setBook(await commit(source, book, action));
      const notice =
        action.kind === "review"
          ? action.reviewed
            ? "Marked as reviewed"
            : "Marked as unreviewed"
          : action.kind === "deleteAccount"
            ? "Account deleted"
            : action.kind === "delete"
              ? "Transaction deleted"
              : action.kind === "save"
                ? action.records.length > 1
                  ? action.records.length + " transactions imported"
                  : "Transaction saved"
                : action.kind === "account"
                  ? "Account saved"
                  : "Settings saved";
      setNotice(notice);
      clearTimeout(timer.current);
      timer.current = window.setTimeout(() => setNotice(""), 2400);
    } catch (err) {
      throw Error(message(err), { cause: err });
    } finally {
      lock.current = false;
      setSaving(false);
    }
  }
  if (error)
    return (
      <main className="center">
        <section className="panel">
          <Brand />
          <h2>Couldn’t load your budget</h2>
          <p>{error}</p>
          {cloud && (
            <p>
              For an existing project, apply supabase/upgrade.sql in Supabase,
              then reload.
            </p>
          )}
          <button className="primary" onClick={() => location.reload()}>
            Try again
          </button>
          {source.mode === "cloud" && (
            <button className="secondary" onClick={() => void source.signOut()}>
              Sign out
            </button>
          )}
        </section>
      </main>
    );
  if (!book)
    return (
      <main className="center">
        <Brand />
      </main>
    );
  const current = pages.find((p) => p.url === page) ?? pages[0];
  const legacy =
    cloud && (page === "/budget" || page === "/bills" || page === "/goals");
  return (
    <Context.Provider
      value={{
        book,
        source,
        range,
        anchor: anchor || today,
        today,
        open,
        save,
        saving,
        money: (c) => formatMoney(c, book.currency),
        history,
        jump,
      }}
    >
      <Header path={legacy ? page : current.url} />
      <main className="wrap content">
        {legacy ? (
          <ProfileProvider>
            {page === "/bills" ? (
              <BillsPage />
            ) : page === "/goals" ? (
              <GoalsPage />
            ) : (
              <BudgetPage />
            )}
          </ProfileProvider>
        ) : (
          <>
            <div className="heading">
              <h1>{current.title}</h1>
              {current.url !== "/accounts" && (
                <PeriodBar
                  choose={(p) => {
                    setPeriod(p);
                    showAllDates(false);
                  }}
                  allDates={current.url === "/transactions" && allDates}
                  showAll={
                    current.url === "/transactions"
                      ? () => showAllDates(true)
                      : undefined
                  }
                />
              )}
            </div>
            {current.url === "/accounts" ? (
              <Accounts />
            ) : current.url === "/transactions" ? (
              <History
                key={revision}
                initial={filters}
                allDates={allDates}
                resetDates={() => showAllDates(true)}
              />
            ) : (
              <Overview />
            )}
          </>
        )}
      </main>
      {popup && <Dialog popup={popup} key={popup.name} />}
      {notice && (
        <div role="status" className="notice">
          {notice}
        </div>
      )}
    </Context.Provider>
  );
}
function SignedIn() {
  const { loading, user, signOut } = useAuth();
  if (loading)
    return (
      <main className="center">
        <Brand />
      </main>
    );
  if (!user) return <AuthPage />;
  return (
    <Manager
      key={user.id}
      source={{
        mode: "cloud",
        userId: user.id,
        email: user.email ?? "",
        name: user.user_metadata.full_name ?? "",
        signOut,
      }}
    />
  );
}
export default function App() {
  if (incompleteConfig)
    return (
      <main className="center">
        Supply both Supabase environment variables or leave both empty for local
        mode.
      </main>
    );
  return cloud ? (
    <AuthProvider>
      <SignedIn />
    </AuthProvider>
  ) : (
    <Manager source={localSource()} />
  );
}
