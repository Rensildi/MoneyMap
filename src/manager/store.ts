import { database } from "../lib/supabaseClient";
import {
  fetchAccounts,
  saveAccount,
  deleteAccount,
} from "../services/accountService";
import { seedDefaultCategoriesIfNeeded } from "../services/categoryService";
import { fetchTransactions } from "../services/transactionService";
import { demoBook, emptyBook } from "./demo";
import { applyChange, type Change, type Ledger } from "./ledger";

export type Source =
  | {
      mode: "cloud";
      userId: string;
      email: string;
      name: string;
      signOut: () => Promise<void>;
    }
  | { mode: "demo" | "local" };
const key = (mode: string) => "moneymap.v2." + mode;
export function localSource(): Source {
  try {
    return {
      mode:
        localStorage.getItem("moneymap.mode") === "local" ? "local" : "demo",
    };
  } catch {
    return { mode: "demo" };
  }
}
export function changeMode(mode: "local" | "demo") {
  localStorage.setItem("moneymap.mode", mode);
  window.location.hash = "#/";
  window.location.reload();
}
export function message(err: unknown) {
  if (err && typeof err === "object" && "message" in err)
    return String(err.message);
  return "Could not complete the request.";
}
async function readCloud(id: string): Promise<Ledger> {
  const [accounts, categories, transactions, profile] = await Promise.all([
    fetchAccounts(id),
    seedDefaultCategoriesIfNeeded(id),
    fetchTransactions(id),
    database()
      .from("profiles")
      .select("currency,monthly_budget_cents")
      .eq("id", id)
      .maybeSingle(),
  ]);
  if (profile.error) throw profile.error;
  return {
    accounts,
    categories,
    transactions,
    currency: profile.data?.currency ?? "USD",
    monthlyBudget: profile.data?.monthly_budget_cents ?? undefined,
  };
}
const pending = new Map<string, Promise<Ledger>>();
export async function load(source: Source): Promise<Ledger> {
  if (source.mode === "cloud") {
    const id = source.userId;
    if (!pending.has(id))
      pending.set(
        id,
        readCloud(id).finally(() => pending.delete(id)),
      );
    return pending.get(id)!;
  }
  const existing = localStorage.getItem(key(source.mode));
  if (existing) return JSON.parse(existing);
  return source.mode === "demo" ? demoBook() : emptyBook();
}
export async function commit(source: Source, book: Ledger, action: Change) {
  const next = applyChange(book, action);
  if (source.mode !== "cloud") {
    const current = localStorage.getItem(key(source.mode));
    if (current && current !== JSON.stringify(book))
      throw Error("Another tab changed your data. Reload to continue.");
    localStorage.setItem(key(source.mode), JSON.stringify(next));
    return next;
  }
  const id = source.userId;
  if (action.kind === "account")
    await saveAccount(id, action.record, action.original);
  else if (action.kind === "deleteAccount") await deleteAccount(action.id);
  else if (action.kind === "settings") {
    const { error } = await database()
      .from("profiles")
      .upsert({
        id,
        currency: action.currency,
        monthly_budget_cents: action.monthlyBudget ?? null,
      });
    if (error) throw error;
  } else {
    const operation =
      action.kind === "save" ? (action.edit ? "edit" : "insert") : action.kind;
    const entries = action.kind === "save" ? action.records : [action];
    const { error } = await database().rpc("moneymap_post", {
      operation,
      entries,
    });
    if (error) throw error;
  }
  return next;
}
