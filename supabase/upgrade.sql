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
