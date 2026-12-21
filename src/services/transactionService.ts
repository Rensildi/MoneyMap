import { database } from "../lib/supabaseClient";
import type { Transaction, TransactionType } from "../types/transaction";

type TransactionRow = {
  id: string;
  user_id: string;
  type: TransactionType;
  amount_cents: number;
  account_id: string;
  transfer_account_id?: string | null;
  category_id?: string | null;
  merchant?: string | null;
  notes?: string | null;
  transaction_date: string;
  created_at: string;
  reviewed: boolean;
};

function mapTransactionRow(row: TransactionRow): Transaction {
  return {
    id: row.id,
    type: row.type,
    amountCents: row.amount_cents,
    accountId: row.account_id,
    transferAccountId: row.transfer_account_id ?? undefined,
    categoryId: row.category_id ?? undefined,
    merchant: row.merchant ?? undefined,
    notes: row.notes ?? undefined,
    transactionDate: row.transaction_date,
    createdAt: row.created_at,
    reviewed: row.reviewed,
  };
}

export async function fetchTransactions(
  userId: string,
): Promise<Transaction[]> {
  const rows: Transaction[] = [];
  // Use the actual response length even on projects with a custom API row cap.
  for (;;) {
    const { data, error, count } = await database()
      .from("transactions")
      .select(
        "id,type,amount_cents,account_id,transfer_account_id,category_id,merchant,notes,transaction_date,created_at,reviewed",
        { count: "exact" },
      )
      .eq("user_id", userId)
      .order("transaction_date", { ascending: false })
      .order("created_at", { ascending: false })
      .order("id", { ascending: false })
      .range(rows.length, rows.length + 499);
    if (error) throw error;
    rows.push(...data.map((t) => mapTransactionRow(t as TransactionRow)));
    if (!data.length || (count != null && rows.length >= count)) return rows;
  }
}
