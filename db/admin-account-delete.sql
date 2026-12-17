-- Base externe : après admin-account-status.sql, admin-account-roles.sql et admin-contact.sql.
-- Auth est supprimé par l’API Admin côté serveur, jamais par un DELETE SQL de l’application.
-- Le trigger lifecycle prépare les tables publiques dans la même transaction que l’API Auth.
begin;
create table if not exists public.account_deletion_audit (
 target_id uuid primary key, actor_id uuid not null, reason text not null,
 prepared_at timestamptz not null default now(), deleted_at timestamptz
);
grant select on public.account_deletion_audit to authenticated;
grant all on public.account_deletion_audit to service_role;
revoke all on public.account_deletion_audit from anon;
alter table public.account_deletion_audit enable row level security;
create index if not exists account_deletion_actor_idx on public.account_deletion_audit(actor_id);
drop policy if exists "Admin deletion audit" on public.account_deletion_audit;
create policy "Admin deletion audit" on public.account_deletion_audit for select to authenticated
using(public.account_is_active(auth.uid()) and public.has_role(auth.uid(),'admin'));
-- Les audits restent des références UUID, pas des dépendances bloquant l’effacement Auth.
do $$ declare r record; begin
 for r in select c.conname,c.conrelid::regclass as tab from pg_constraint c
 where c.contype='f' and c.confrelid='auth.users'::regclass
 and c.conrelid in ('public.account_role_events'::regclass,'public.account_status_events'::regclass)
 loop execute format('alter table %s drop constraint %I',r.tab,r.conname); end loop;
end $$;
create or replace function public.admin_deletion_check(_id uuid) returns jsonb
language plpgsql stable security definer set search_path=public as $$
declare history boolean;
begin
 if not public.account_is_active(auth.uid()) or not public.has_role(auth.uid(),'admin') then raise exception 'Accès réservé à l’administrateur'; end if;
 history := exists(select 1 from declarations where user_id=_id or target_company_id=_id)
   or exists(select 1 from tours where company_id=_id);
 return jsonb_build_object('allowed',_id is distinct from auth.uid() and not public.has_role(_id,'admin') and not history,
  'history',history,'administrator',public.has_role(_id,'admin'));
end $$;
create or replace function public.admin_prepare_account_deletion(_id uuid,_reason text) returns void
language plpgsql security definer set search_path=public as $$
declare current_status text;
begin
 perform pg_advisory_xact_lock(81240307);
 if not public.account_is_active(auth.uid()) or not public.has_role(auth.uid(),'admin') then raise exception 'Accès réservé à l’administrateur'; end if;
 if _id=auth.uid() or public.has_role(_id,'admin') then raise exception 'La suppression d’un administrateur est interdite'; end if;
 if _reason is null or length(btrim(_reason)) not between 3 and 300 then raise exception 'Motif de 3 à 300 caractères obligatoire'; end if;
 perform pg_advisory_xact_lock(hashtextextended(_id::text,41));
 if not exists(select 1 from auth.users where id=_id) then raise exception 'Compte introuvable'; end if;
 if exists(select 1 from declarations where user_id=_id or target_company_id=_id) or exists(select 1 from tours where company_id=_id) then
  raise exception 'Historique présent : utilisez l’anonymisation pour préserver les collectes'; end if;
 select coalesce((select status from account_states where user_id=_id),'active') into current_status;
 if current_status <> 'anonymized' then perform admin_set_account_status(_id,current_status,'anonymized',_reason); end if;
 insert into account_deletion_audit(target_id,actor_id,reason) values(_id,auth.uid(),btrim(_reason)) on conflict(target_id) do nothing;
end $$;
create or replace function public.finalize_account_deletion() returns trigger
language plpgsql security definer set search_path=public as $$
begin
 -- App-owned Auth lifecycle trigger only. No managed Auth objects are rewritten.
 if not exists(select 1 from account_deletion_audit where target_id=old.id and deleted_at is null) then return old; end if;
 perform pg_advisory_xact_lock(hashtextextended(old.id::text,41));
 if public.has_role(old.id,'admin') or exists(select 1 from declarations where user_id=old.id or target_company_id=old.id)
 or exists(select 1 from tours where company_id=old.id) then raise exception 'Compte protégé : historique ou rôle administrateur'; end if;
 if not exists(select 1 from account_states where user_id=old.id and status='anonymized') then raise exception 'Compte non préparé'; end if;
 delete from site_message_records where recipient_id=old.id;
 delete from company_prices where company_id=old.id;
 delete from companies where id=old.id;
 delete from user_roles where user_id=old.id;
 delete from profiles where id=old.id;
 delete from account_states where user_id=old.id;
 update account_deletion_audit set deleted_at=now() where target_id=old.id;
 return old;
end $$;
drop trigger if exists recychub_account_deletion on auth.users;
create trigger recychub_account_deletion before delete on auth.users for each row execute function public.finalize_account_deletion();
revoke all on function public.admin_deletion_check(uuid),public.admin_prepare_account_deletion(uuid,text),public.finalize_account_deletion() from public,anon;
grant execute on function public.admin_deletion_check(uuid),public.admin_prepare_account_deletion(uuid,text) to authenticated;
commit;