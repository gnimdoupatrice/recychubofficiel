-- À appliquer manuellement après admin-account-roles.sql sur la base externe.
-- Suspension réversible ; anonymisation irréversible sans destruction des collectes.
-- Le contrôle PostgREST couvre aussi les anciens JWT et les RPC SECURITY DEFINER.
-- Ne couvre pas Storage/Realtime : aucune donnée privée ne doit y être publiée.
begin;
create table if not exists public.account_states (
  user_id uuid primary key references auth.users(id),
  status text not null check (status in ('active','suspended','anonymized')),
  updated_at timestamptz not null default now()
);
grant select on public.account_states to authenticated;
grant all on public.account_states to service_role;
alter table public.account_states enable row level security;
create table if not exists public.account_status_events (
  id uuid primary key default gen_random_uuid(),
  target_id uuid not null references auth.users(id),
  actor_id uuid not null references auth.users(id),
  previous_status text not null,
  next_status text not null,
  reason text not null check (length(btrim(reason)) between 3 and 300),
  created_at timestamptz not null default now()
);
grant select on public.account_status_events to authenticated;
grant all on public.account_status_events to service_role;
alter table public.account_status_events enable row level security;
revoke all on public.account_states, public.account_status_events from anon;
revoke insert,update,delete on public.account_states, public.account_status_events from authenticated;
create index if not exists account_status_events_target_idx on public.account_status_events(target_id,created_at desc);

create or replace function public.account_is_active(_id uuid) returns boolean
language sql stable security definer set search_path=public as $$
  select _id is not null and exists(select 1 from auth.users where id=_id and (banned_until is null or banned_until <= now()))
    and not exists(select 1 from account_states where user_id=_id and status <> 'active')
$$;
drop policy if exists "Account state owner or admin" on public.account_states;
create policy "Account state owner or admin" on public.account_states for select to authenticated
using (user_id=auth.uid() or public.has_role(auth.uid(),'admin'));
drop policy if exists "Admin status audit" on public.account_status_events;
create policy "Admin status audit" on public.account_status_events for select to authenticated using (public.has_role(auth.uid(),'admin'));

create or replace function public.check_account_access() returns void
language plpgsql security definer set search_path=public as $$
begin
  if auth.uid() is not null then
    -- Shared per-account lock prevents a request racing suspension/anonymisation.
    perform pg_advisory_xact_lock_shared(hashtextextended(auth.uid()::text, 41));
    if not public.account_is_active(auth.uid()) then
      raise sqlstate '42501' using message='Compte suspendu ou anonymisé. Contactez l’administrateur.';
    end if;
  end if;
end $$;

create or replace function public.admin_account_statuses(_ids uuid[]) returns jsonb
language plpgsql stable security definer set search_path=public as $$
begin
  if not public.account_is_active(auth.uid()) or not public.has_role(auth.uid(),'admin') then raise exception 'Accès réservé à l’administrateur'; end if;
  if coalesce(cardinality(_ids),0)>1000 then raise exception 'Trop de comptes'; end if;
  return coalesce((select jsonb_agg(jsonb_build_object('id',u.id,'status',coalesce(s.status,'active'),'updated_at',s.updated_at))
    from auth.users u left join account_states s on s.user_id=u.id where u.id=any(_ids)), '[]'::jsonb);
end $$;
create or replace function public.admin_account_status_history(_id uuid) returns jsonb
language plpgsql stable security definer set search_path=public as $$
begin
  if not public.account_is_active(auth.uid()) or not public.has_role(auth.uid(),'admin') then raise exception 'Accès réservé à l’administrateur'; end if;
  return coalesce((select jsonb_agg(e) from (select id,previous_status,next_status,reason,created_at from account_status_events where target_id=_id order by created_at desc limit 50) e),'[]'::jsonb);
end $$;

create or replace function public.admin_set_account_status(_id uuid,_expected text,_next text,_reason text) returns void
language plpgsql security definer set search_path=public as $$
declare previous text;
begin
  -- Same lock as role changes: the last active administrator stays protected.
  perform pg_advisory_xact_lock(81240307);
  if not public.account_is_active(auth.uid()) or not public.has_role(auth.uid(),'admin') then raise exception 'Accès réservé à l’administrateur'; end if;
  if _id=auth.uid() then raise exception 'Un autre administrateur doit gérer votre compte'; end if;
  perform pg_advisory_xact_lock(hashtextextended(_id::text,41));
  perform 1 from auth.users where id=_id for update;
  if not found then raise exception 'Compte introuvable'; end if;
  select coalesce((select status from account_states where user_id=_id),'active') into previous;
  if _expected is null or previous is distinct from _expected then raise exception 'Le compte a changé. Actualisez'; end if;
  if previous='anonymized' then raise exception 'Un compte anonymisé ne peut pas être réactivé'; end if;
  if _next is null or _next not in ('active','suspended','anonymized') or _next=previous then raise exception 'État invalide'; end if;
  if _reason is null or length(btrim(_reason)) not between 3 and 300 then raise exception 'Indiquez un motif de 3 à 300 caractères'; end if;
  if _next <> 'active' and public.account_is_active(_id) and public.has_role(_id,'admin') and
    (select count(distinct user_id) from user_roles where role='admin' and public.account_is_active(user_id)) <= 1
    then raise exception 'Impossible de désactiver le dernier administrateur actif'; end if;
  if _next='anonymized' then
    if exists(select 1 from declarations where user_id=_id and status in ('pending','scheduled')) or
       exists(select 1 from tours where company_id=_id and status='planned')
       then raise exception 'Clôturez les déclarations et tournées actives avant l’anonymisation'; end if;
    update profiles set full_name='Compte anonymisé',phone='anonymized-'||_id::text,address='',quartier='',city='' where id=_id;
    update companies set name='Entreprise anonymisée',description='',city='' where id=_id;
    update declarations set address='',note='' where user_id=_id and note not like '[DON]%';
    update declarations set address='',note='[DON]' where user_id=_id and note like '[DON]%';
    update tours set note='' where company_id=_id;
    if exists(select 1 from information_schema.columns where table_schema='public' and table_name='declarations' and column_name='cancellation_detail') then
      execute 'update public.declarations set cancellation_detail=null where user_id=$1' using _id;
    end if;
    update auth.users set email='anonymized-'||_id::text||'@tel.ecocollecte.app',phone=null,
      encrypted_password=null,raw_user_meta_data='{}'::jsonb where id=_id;
    delete from auth.identities where user_id=_id;
  end if;
  update auth.users set banned_until=case when _next='active' then null else '2999-12-31T00:00:00Z'::timestamptz end where id=_id;
  -- Invalidate refresh tokens and sessions. The pre-request guard rejects existing access tokens too.
  if _next <> 'active' then
    delete from auth.refresh_tokens where user_id=_id::text;
    delete from auth.sessions where user_id=_id;
  end if;
  insert into account_states(user_id,status) values(_id,_next)
    on conflict(user_id) do update set status=excluded.status,updated_at=now();
  insert into account_status_events(target_id,actor_id,previous_status,next_status,reason)
    values(_id,auth.uid(),previous,_next,btrim(_reason));
end $$;

-- Role removal must count active administrators, not suspended ones.
create or replace function public.guard_active_admin_role() returns trigger
language plpgsql security definer set search_path=public as $$
begin
  perform pg_advisory_xact_lock(81240307);
  if old.role='admin' and public.account_is_active(old.user_id) and
     (select count(distinct user_id) from user_roles where role='admin' and public.account_is_active(user_id))<=1 then
    raise exception 'Impossible de retirer le dernier administrateur actif';
  end if;
  return old;
end $$;
drop trigger if exists protect_active_admin_role on public.user_roles;
create trigger protect_active_admin_role before delete on public.user_roles for each row execute function public.guard_active_admin_role();

revoke all on function public.account_is_active(uuid),public.check_account_access(),
  public.admin_account_statuses(uuid[]),public.admin_account_status_history(uuid),public.admin_set_account_status(uuid,text,text,text),public.guard_active_admin_role() from public,anon;
grant execute on function public.account_is_active(uuid),public.check_account_access(),
  public.admin_account_statuses(uuid[]),public.admin_account_status_history(uuid),public.admin_set_account_status(uuid,text,text,text) to authenticated,service_role;
grant execute on function public.check_account_access() to anon;

-- Fail rather than silently replacing an existing API pre-request hook.
do $$
declare existing text;
begin
  select substring(v from length('pgrst.db_pre_request=')+1) into existing
    from pg_roles r cross join lateral unnest(r.rolconfig) v
    where r.rolname='authenticator' and v like 'pgrst.db_pre_request=%';
  if existing is not null and existing not in ('','public.check_account_access') then
    raise exception 'Un contrôle API existe déjà (%). Combinez-le avec check_account_access avant activation.',existing;
  end if;
end $$;
alter role authenticator set pgrst.db_pre_request='public.check_account_access';
notify pgrst,'reload config';
notify pgrst,'reload schema';
commit;