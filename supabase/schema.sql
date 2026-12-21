create extension if not exists "pgcrypto";

-- =========================
-- PROFILES
-- =========================

create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  full_name text,
  email text,
  currency text not null default 'USD',
  default_free_spending_limit_cents integer not null default 40000,
  theme text not null default 'light',
  bill_reminders_enabled boolean not null default true,
  budget_warnings_enabled boolean not null default true,
  goal_reminders_enabled boolean not null default false,
  created_at timestamptz not null default now()
);

alter table public.profiles enable row level security;

create policy "Users can view their own profile"
on public.profiles
for select
to authenticated
using (auth.uid() = id);

create policy "Users can update their own profile"
on public.profiles
for update
to authenticated
using (auth.uid() = id)
with check (auth.uid() = id);

create policy "Users can insert their own profile"
on public.profiles
for insert
to authenticated
with check (auth.uid() = id);


-- =========================
-- ACCOUNTS
-- =========================

create table if not exists public.accounts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  name text not null,
  type text not null check (
    type in ('checking', 'savings', 'cash', 'credit_card', 'loan', 'investment')
  ),
  balance_cents integer not null default 0,
  created_at timestamptz not null default now()
);

alter table public.accounts enable row level security;

create policy "Users can manage their own accounts"
on public.accounts
for all
to authenticated
using (auth.uid() = user_id)
with check (auth.uid() = user_id);


-- =========================
-- CATEGORIES
-- =========================

create table if not exists public.categories (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  name text not null,
  type text not null check (type in ('income', 'expense')),
  counts_toward_free_spending boolean not null default false,
  created_at timestamptz not null default now()
);

alter table public.categories enable row level security;

create policy "Users can manage their own categories"
on public.categories
for all
to authenticated
using (auth.uid() = user_id)
with check (auth.uid() = user_id);


-- =========================
-- TRANSACTIONS
-- =========================

create table if not exists public.transactions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  type text not null check (type in ('income', 'expense', 'transfer')),
  amount_cents integer not null check (amount_cents > 0),
  account_id uuid not null references public.accounts(id) on delete cascade,
  transfer_account_id uuid references public.accounts(id) on delete set null,
  category_id uuid references public.categories(id) on delete set null,
  merchant text,
  notes text,
  transaction_date date not null,
  created_at timestamptz not null default now()
);

alter table public.transactions enable row level security;

create policy "Users can view their own transactions"
on public.transactions
for select
to authenticated
using (auth.uid() = user_id);

create policy "Users can insert their own transactions"
on public.transactions
for insert
to authenticated
with check (
  auth.uid() = user_id
  and exists (
    select 1 from public.accounts
    where accounts.id = transactions.account_id
    and accounts.user_id = auth.uid()
  )
  and (
    transfer_account_id is null
    or exists (
      select 1 from public.accounts
      where accounts.id = transactions.transfer_account_id
      and accounts.user_id = auth.uid()
    )
  )
  and (
    category_id is null
    or exists (
      select 1 from public.categories
      where categories.id = transactions.category_id
      and categories.user_id = auth.uid()
    )
  )
);

create policy "Users can update their own transactions"
on public.transactions
for update
to authenticated
using (auth.uid() = user_id)
with check (auth.uid() = user_id);

create policy "Users can delete their own transactions"
on public.transactions
for delete
to authenticated
using (auth.uid() = user_id);


-- =========================
-- FREE SPENDING LIMITS
-- =========================

create table if not exists public.free_spending_limits (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  month text not null,
  limit_cents integer not null default 0,
  created_at timestamptz not null default now(),
  unique(user_id, month)
);

alter table public.free_spending_limits enable row level security;

create policy "Users can manage their own free spending limits"
on public.free_spending_limits
for all
to authenticated
using (auth.uid() = user_id)
with check (auth.uid() = user_id);


-- =========================
-- MONTHLY BUDGETS
-- =========================

create table if not exists public.monthly_budgets (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  category_id uuid not null references public.categories(id) on delete cascade,
  month text not null,
  budgeted_cents integer not null default 0,
  created_at timestamptz not null default now(),
  unique(user_id, category_id, month)
);

alter table public.monthly_budgets enable row level security;

create policy "Users can manage their own monthly budgets"
on public.monthly_budgets
for all
to authenticated
using (auth.uid() = user_id)
with check (
  auth.uid() = user_id
  and exists (
    select 1 from public.categories
    where categories.id = monthly_budgets.category_id
    and categories.user_id = auth.uid()
  )
);


-- =========================
-- BILLS
-- =========================

create table if not exists public.bills (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  name text not null,
  amount_cents integer not null check (amount_cents > 0),
  category_id uuid references public.categories(id) on delete set null,
  account_id uuid references public.accounts(id) on delete set null,
  due_day integer not null check (due_day >= 1 and due_day <= 31),
  frequency text not null default 'monthly' check (
    frequency in ('weekly', 'monthly', 'yearly')
  ),
  is_active boolean not null default true,
  created_at timestamptz not null default now()
);

alter table public.bills enable row level security;

create policy "Users can manage their own bills"
on public.bills
for all
to authenticated
using (auth.uid() = user_id)
with check (auth.uid() = user_id);


-- =========================
-- BILL PAYMENTS
-- Paid/unpaid status per month
-- =========================

create table if not exists public.bill_payments (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  bill_id uuid not null references public.bills(id) on delete cascade,
  month text not null,
  paid_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  unique(user_id, bill_id, month)
);

alter table public.bill_payments enable row level security;

create policy "Users can manage their own bill payments"
on public.bill_payments
for all
to authenticated
using (auth.uid() = user_id)
with check (
  auth.uid() = user_id
  and exists (
    select 1 from public.bills
    where bills.id = bill_payments.bill_id
    and bills.user_id = auth.uid()
  )
);


-- =========================
-- GOALS
-- =========================

create table if not exists public.goals (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  name text not null,
  type text not null check (
    type in ('emergency_fund', 'vacation', 'car', 'house', 'debt_payoff', 'custom')
  ),
  target_cents integer not null check (target_cents > 0),
  current_cents integer not null default 0,
  target_date date,
  created_at timestamptz not null default now()
);

alter table public.goals enable row level security;

create policy "Users can manage their own goals"
on public.goals
for all
to authenticated
using (auth.uid() = user_id)
with check (auth.uid() = user_id);


-- =========================
-- AUTO CREATE PROFILE AFTER SIGNUP
-- =========================

create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.profiles (id, email, full_name)
  values (
    new.id,
    new.email,
    coalesce(new.raw_user_meta_data->>'full_name', '')
  );

  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;

create trigger on_auth_user_created
after insert on auth.users
for each row execute procedure public.handle_new_user();

-- Run once on an existing MoneyMap project. Safe to run again.
begin;
alter table public.accounts
  add column if not exists credit_limit_cents integer check (credit_limit_cents > 0),
  add column if not exists monthly_limit_cents integer check (monthly_limit_cents > 0);
alter table public.profiles add column if not exists monthly_budget_cents integer check (monthly_budget_cents > 0);
alter table public.transactions add column if not exists reviewed boolean not null default false;
create index if not exists moneymap_history on public.transactions(user_id,transaction_date desc,created_at desc,id desc);

-- All writes run as the signed-in user, under the existing row policies.
-- Lock the user's accounts in one order for both legs of a transfer.
create or replace function public.moneymap_post(operation text, entries jsonb)
returns void language plpgsql security invoker set search_path = '' as $$
declare
  owner_id uuid := auth.uid();
  item jsonb;
  old_row public.transactions%rowtype;
  tid uuid;
  src uuid;
  dest uuid;
  cat uuid;
  value_cents integer;
  kind text;
begin
  if owner_id is null then raise exception 'Sign in first.'; end if;
  if operation is null or operation not in ('insert','edit','delete','review') or
     entries is null or jsonb_typeof(entries)<>'array' or jsonb_array_length(entries)=0 then
    raise exception 'Invalid transaction request.';
  end if;
  perform id from public.accounts where user_id=owner_id order by id for update;
  for item in select jsonb_array_elements(entries) loop
    tid := (item->>'id')::uuid;
    if operation <> 'insert' then
      select * into old_row from public.transactions where id=tid and user_id=owner_id for update;
      if not found then raise exception 'Transaction no longer exists.'; end if;
      if operation='review' then
        update public.transactions set reviewed=(item->>'reviewed')::boolean where id=tid and user_id=owner_id;
        continue;
      end if;
      update public.accounts set balance_cents=balance_cents +
        case when old_row.type='income' then -old_row.amount_cents else old_row.amount_cents end
        where id=old_row.account_id and user_id=owner_id;
      if old_row.type='transfer' then
        update public.accounts set balance_cents=balance_cents-old_row.amount_cents
          where id=old_row.transfer_account_id and user_id=owner_id;
      end if;
      if operation='delete' then
        delete from public.transactions where id=tid and user_id=owner_id;
        continue;
      end if;
    end if;
    src := (item->>'accountId')::uuid;
    dest := (item->>'transferAccountId')::uuid;
    cat := (item->>'categoryId')::uuid;
    value_cents := (item->>'amountCents')::integer;
    kind := item->>'type';
    if not exists (select from public.accounts where id=src and user_id=owner_id) then
      raise exception 'Choose an account you own.';
    end if;
    if kind='transfer' then
      if dest=src or not exists(select from public.accounts where id=dest and user_id=owner_id) then
        raise exception 'Choose two distinct accounts you own.';
      end if;
      cat:=null;
    else
      dest:=null;
      if cat is not null and not exists(select from public.categories where id=cat and user_id=owner_id and type=kind) then
        raise exception 'Invalid category.';
      end if;
    end if;
    if operation='insert' then
      insert into public.transactions(id,user_id,type,amount_cents,account_id,transfer_account_id,category_id,merchant,notes,transaction_date,reviewed)
        values(tid,owner_id,kind,value_cents,src,dest,cat,item->>'merchant',item->>'notes',(item->>'transactionDate')::date,coalesce((item->>'reviewed')::boolean,false));
    else
      update public.transactions set type=kind,amount_cents=value_cents,account_id=src,
        transfer_account_id=dest,category_id=cat,merchant=item->>'merchant',notes=item->>'notes',
        transaction_date=(item->>'transactionDate')::date,reviewed=coalesce((item->>'reviewed')::boolean,false)
        where id=tid and user_id=owner_id;
    end if;
    update public.accounts set balance_cents=balance_cents +
      case when kind='income' then value_cents else -value_cents end
      where id=src and user_id=owner_id;
    if kind='transfer' then
      update public.accounts set balance_cents=balance_cents+value_cents where id=dest and user_id=owner_id;
    end if;
  end loop;
end; $$;

create or replace function public.moneymap_remove_account(target uuid)
returns void language plpgsql security invoker set search_path = '' as $$
begin
 perform id from public.accounts where id=target and user_id=auth.uid() for update;
 if not found then raise exception 'Account not found.'; end if;
 if exists(select from public.transactions where user_id=auth.uid() and (account_id=target or transfer_account_id=target))
 or exists(select from public.bills where user_id=auth.uid() and account_id=target) then
   raise exception 'Move linked transactions or bills before removing this account.';
 end if;
 delete from public.accounts where id=target and user_id=auth.uid();
end; $$;
revoke execute on function public.moneymap_post(text,jsonb), public.moneymap_remove_account(uuid) from public;
grant execute on function public.moneymap_post(text,jsonb), public.moneymap_remove_account(uuid) to authenticated;
commit;
