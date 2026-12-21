import { database } from "../lib/supabaseClient";
import type { Account, AccountType } from "../types/account";

export async function fetchAccounts(userId: string): Promise<Account[]> {
  const { data, error } = await database()
    .from("accounts")
    .select("id,name,type,balance_cents,credit_limit_cents,monthly_limit_cents")
    .eq("user_id", userId)
    .order("created_at");
  if (error) throw error;
  return data.map((a) => ({
    id: a.id,
    name: a.name,
    type: a.type as AccountType,
    balanceCents: a.balance_cents,
    creditLimitCents: a.credit_limit_cents ?? undefined,
    monthlyLimitCents: a.monthly_limit_cents ?? undefined,
  }));
}

export async function saveAccount(
  userId: string,
  a: Account,
  original?: Account,
) {
  const row = {
    name: a.name,
    type: a.type,
    balance_cents: a.balanceCents,
    credit_limit_cents: a.creditLimitCents ?? null,
    monthly_limit_cents: a.monthlyLimitCents ?? null,
  };
  const table = database().from("accounts");
  const query = original
    ? table
        .update(row)
        .eq("user_id", userId)
        .eq("id", a.id)
        .eq("balance_cents", original.balanceCents)
    : table.insert({ ...row, id: a.id, user_id: userId });
  const { data, error } = await query.select("id").maybeSingle();
  if (error) throw error;
  if (!data) throw Error("This balance changed. Reload before editing it.");
}
export async function deleteAccount(id: string) {
  const { error } = await database().rpc("moneymap_remove_account", {
    target: id,
  });
  if (error) throw error;
}
