import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { PGlite } from "@electric-sql/pglite";
test("Existing schema upgrade, row isolation, two-sided transfers and atomic imports", async () => {
  const db = new PGlite();
  const id = crypto.randomUUID(),
    other = crypto.randomUUID(),
    bank = crypto.randomUUID(),
    card = crypto.randomUUID(),
    foreign = crypto.randomUUID();
  const schema = await readFile("supabase/schema.sql", "utf8");
  const upgrade = await readFile("supabase/upgrade.sql", "utf8");
  assert.ok(
    schema.endsWith(upgrade),
    "Fresh install must contain the latest upgrade",
  );
  try {
    // Stub only the Supabase auth identity in an in-memory Postgres instance.
    await db.exec(
      "create role authenticated; create schema auth; create table auth.users(id uuid primary key,email text,raw_user_meta_data jsonb);create function auth.uid() returns uuid language sql stable as $$ select current_setting('test.uid')::uuid $$;",
    );
    await db.exec(
      schema
        .slice(0, -upgrade.length)
        .replace('create extension if not exists "pgcrypto";', ""),
    );
    await db.query("insert into auth.users(id) values($1),($2)", [id, other]);
    await db.query(
      "insert into public.accounts(id,user_id,name,type,balance_cents) values($1,$4,'Checking','checking',100000),($2,$4,'Visa','credit_card',-10000),($3,$5,'Foreign','cash',15000)",
      [bank, card, foreign, id, other],
    );
    await db.exec(upgrade);
    await db.exec(upgrade);
    await db.exec(
      "grant usage on schema public,auth to authenticated; grant select,insert,update,delete on all tables in schema public to authenticated;set role authenticated;",
    );
    await db.query("select set_config('test.uid',$1,false)", [id]);
    const post = (op, ...records) =>
      db.query("select public.moneymap_post($1,$2::jsonb)", [
        op,
        JSON.stringify(records),
      ]);
    const balances = async () =>
      (
        await db.query(
          "select balance_cents from public.accounts order by name",
        )
      ).rows.map((r) => r.balance_cents);
    const payment = {
      id: crypto.randomUUID(),
      type: "transfer",
      amountCents: 2500,
      accountId: bank,
      transferAccountId: card,
      transactionDate: "2026-12-19",
    };
    assert.deepEqual(await balances(), [100000, -10000]);
    await post("insert", payment);
    assert.deepEqual(await balances(), [97500, -7500]);
    await post("review", { id: payment.id, reviewed: true });
    assert.equal(
      (await db.query("select reviewed from public.transactions")).rows[0]
        .reviewed,
      true,
    );
    await assert.rejects(
      db.query("select public.moneymap_remove_account($1)", [card]),
      /linked transactions/,
    );
    const charge = {
      ...payment,
      type: "expense",
      accountId: card,
      transferAccountId: null,
      amountCents: 800,
    };
    await post("edit", charge);
    assert.deepEqual(await balances(), [100000, -10800]);
    await post("delete", { id: charge.id });
    assert.deepEqual(await balances(), [100000, -10000]);
    await assert.rejects(
      post("insert", charge, {
        ...payment,
        id: crypto.randomUUID(),
        transferAccountId: foreign,
      }),
      /distinct accounts/,
    );
    assert.deepEqual(await balances(), [100000, -10000]);
    assert.equal(
      (await db.query("select count(*) from public.transactions")).rows[0]
        .count,
      0,
    );
    await assert.rejects(
      post("insert", { ...charge, accountId: foreign }),
      /account you own/,
    );
    await db.query("select public.moneymap_remove_account($1)", [card]);
    assert.deepEqual(await balances(), [100000]);
  } finally {
    await db.close();
  }
});
