-- Base externe : après admin-account-status.sql et admin-account-roles.sql.
begin;
create table if not exists public.site_message_records (
 id uuid primary key default gen_random_uuid(), recipient_id uuid not null, sender_id uuid not null,
 body text not null check(length(btrim(body)) between 1 and 2000), created_at timestamptz not null default now(), read_at timestamptz
);
grant select on public.site_message_records to authenticated;
grant all on public.site_message_records to service_role;
revoke all on public.site_message_records from anon;
alter table public.site_message_records enable row level security;
create index if not exists site_messages_recipient_idx on public.site_message_records(recipient_id,created_at desc);
create index if not exists site_messages_sender_idx on public.site_message_records(sender_id);
drop policy if exists "Private site messages" on public.site_message_records;
create policy "Private site messages" on public.site_message_records for select to authenticated
using(public.account_is_active(auth.uid()) and (recipient_id=auth.uid() or public.has_role(auth.uid(),'admin')));
create or replace function public.site_messages(_recipient uuid) returns setof public.site_message_records
language plpgsql stable security definer set search_path=public as $$
begin
 if not public.account_is_active(auth.uid()) or (_recipient is distinct from auth.uid() and not public.has_role(auth.uid(),'admin')) then raise exception 'Accès refusé'; end if;
 return query select * from site_message_records where recipient_id=_recipient order by created_at desc,id desc limit 100;
end $$;
create or replace function public.admin_send_message(_recipient uuid,_body text) returns uuid
language plpgsql security definer set search_path=public as $$
declare mid uuid;
begin
 if not public.account_is_active(auth.uid()) or not public.has_role(auth.uid(),'admin') then raise exception 'Accès réservé à l’administrateur'; end if;
 perform pg_advisory_xact_lock_shared(hashtextextended(_recipient::text,41));
 if not public.account_is_active(_recipient) then raise exception 'Compte destinataire indisponible'; end if;
 if _body is null or length(btrim(_body)) not between 1 and 2000 then raise exception 'Message de 1 à 2 000 caractères obligatoire'; end if;
 insert into site_message_records(recipient_id,sender_id,body) values(_recipient,auth.uid(),btrim(_body)) returning id into mid;
 return mid;
end $$;
create or replace function public.read_site_message(_id uuid) returns void
language plpgsql security definer set search_path=public as $$
begin
 if not public.account_is_active(auth.uid()) then raise exception 'Accès refusé'; end if;
 update site_message_records set read_at=coalesce(read_at,now()) where id=_id and recipient_id=auth.uid();
 if not found then raise exception 'Message introuvable'; end if;
end $$;
revoke all on function public.site_messages(uuid),public.admin_send_message(uuid,text),public.read_site_message(uuid) from public,anon;
grant execute on function public.site_messages(uuid),public.admin_send_message(uuid,text),public.read_site_message(uuid) to authenticated;
commit;