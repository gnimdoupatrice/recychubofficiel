-- À exécuter sur le projet externe dans SQL Editor, après la supervision.
begin;
alter table public.declarations add column if not exists cancellation_reason text, add column if not exists cancellation_detail text, add column if not exists cancelled_at timestamptz, add column if not exists cancelled_by text;
create table if not exists public.tour_incidents (
 id uuid primary key default gen_random_uuid(), tour_id uuid not null references public.tours(id), declaration_id uuid not null references public.declarations(id),
 material_id text not null, quartier text not null, estimated_kg numeric not null,
 kind text not null check (kind in ('cancelled','not_collected')), reason text not null, actor text not null, created_at timestamptz not null default now()
);
grant select on public.tour_incidents to authenticated;
grant all on public.tour_incidents to service_role;
alter table public.tour_incidents enable row level security;
drop policy if exists "Tour owner and admin read incidents" on public.tour_incidents;
create policy "Tour owner and admin read incidents" on public.tour_incidents for select to authenticated using (public.owns_tour(tour_id,auth.uid()) or public.has_role(auth.uid(),'admin'));
create index if not exists tour_incidents_tour_idx on public.tour_incidents(tour_id);
create or replace function public.cancellation_guard() returns trigger language plpgsql security definer set search_path=public as $$
declare passage date;
begin
 if new.status='cancelled' and old.status<>'cancelled' then
  if old.status not in ('pending','scheduled') then raise exception 'Cette déclaration ne peut plus être annulée'; end if;
  if new.cancellation_reason is null or new.cancelled_by is null or new.cancelled_at is null then raise exception 'Un motif est obligatoire. Actualisez l''application'; end if;
  if new.cancelled_by='household' then
   if auth.uid() is distinct from old.user_id then raise exception 'Accès interdit'; end if;
   if old.status='scheduled' then
    select tour_date into passage from tours where id=old.tour_id;
    if passage is null or (passage::timestamp at time zone 'UTC')<=now()+interval '24 hours' then raise exception 'À moins de 24 h du passage, contactez le collecteur'; end if;
   end if;
  elsif new.cancelled_by='admin' then perform public.admin_guard();
  elsif new.cancelled_by='company' then
   if old.tour_id is null or not public.owns_tour(old.tour_id,auth.uid()) then raise exception 'Accès interdit'; end if;
  else raise exception 'Auteur invalide'; end if;
  if old.tour_id is not null then
   insert into tour_incidents(tour_id,declaration_id,material_id,quartier,estimated_kg,kind,reason,actor)
   values(old.tour_id,old.id,old.material_id::text,old.quartier,old.estimated_kg,case when new.cancelled_by='company' then 'not_collected' else 'cancelled' end,new.cancellation_reason,new.cancelled_by);
  end if;
  new.tour_id:=null;
 end if;
 return new;
end $$;
drop trigger if exists cancellation_guard on public.declarations;
create trigger cancellation_guard before update on public.declarations for each row execute function public.cancellation_guard();
create or replace function public.cancel_declaration(_id uuid) returns void language plpgsql security definer set search_path=public as $$
begin raise exception 'Un motif est obligatoire. Actualisez l''application'; end $$;
create or replace function public.cancel_declaration(_id uuid,_reason text,_detail text) returns void language plpgsql security definer set search_path=public as $$
declare d declarations; t tours;
begin
 select * into d from declarations where id=_id for update;
 if not found or d.user_id is distinct from auth.uid() then raise exception 'Déclaration inaccessible'; end if;
 if _reason is null or _reason not in ('entry_error','another_collector','waiting_too_long','unavailable','other') or length(btrim(coalesce(_detail,'')))>300 or (_reason='other' and length(btrim(coalesce(_detail,'')))=0) then raise exception 'Choisissez un motif valide'; end if;
 if d.status='scheduled' then
  select * into t from tours where id=d.tour_id for share;
  if t.tour_date is null or (t.tour_date::timestamp at time zone 'UTC')<=now()+interval '24 hours' then raise exception 'À moins de 24 h du passage, contactez le collecteur'; end if;
 end if;
 if d.status not in ('pending','scheduled') then raise exception 'Déclaration déjà clôturée'; end if;
 update declarations set status='cancelled',cancellation_reason=_reason,cancellation_detail=case when _reason='other' then btrim(_detail) else null end,cancelled_at=now(),cancelled_by='household' where id=_id;
end $$;
create or replace function public.report_stop_incident(_id uuid,_reason text,_detail text) returns void language plpgsql security definer set search_path=public as $$
declare d declarations; t tours;
begin
 select * into d from declarations where id=_id for update;
 if not found or d.tour_id is null then raise exception 'Arrêt inaccessible ou déjà clôturé'; end if;
 select * into t from tours where id=d.tour_id for share;
 if t.company_id is distinct from auth.uid() or t.status<>'planned' or d.status<>'scheduled' then raise exception 'Arrêt non modifiable'; end if;
 if t.tour_date>(now() at time zone 'UTC')::date then raise exception 'Signalez un incident le jour du passage'; end if;
 if _reason is null or _reason not in ('absent','non_conforming','refused','other') or length(btrim(coalesce(_detail,'')))>300 or (_reason='other' and length(btrim(coalesce(_detail,'')))=0) then raise exception 'Choisissez un motif valide'; end if;
 update declarations set status='cancelled',cancellation_reason=_reason,cancellation_detail=case when _reason='other' then btrim(_detail) else null end,cancelled_at=now(),cancelled_by='company' where id=_id;
end $$;
create or replace function public.household_collector_contact(_id uuid) returns json language plpgsql stable security definer set search_path=public as $$
begin return (select json_build_object('name',c.name,'phone',p.phone) from declarations d join tours t on t.id=d.tour_id join companies c on c.id=t.company_id join profiles p on p.id=c.id where d.id=_id and d.user_id=auth.uid() and d.status='scheduled'); end $$;
create or replace function public.admin_cancel_declaration(_id uuid,_reason text,_detail text) returns void language plpgsql security definer set search_path=public as $$
begin
 perform public.admin_guard();
 if _reason is null or _reason not in ('entry_error','another_collector','waiting_too_long','unavailable','other') or length(btrim(coalesce(_detail,'')))>300 or (_reason='other' and length(btrim(coalesce(_detail,'')))=0) then raise exception 'Choisissez un motif valide'; end if;
 perform 1 from declarations where id=_id and status in ('pending','scheduled') for update;
 if not found then raise exception 'Déclaration déjà clôturée'; end if;
 update declarations set status='cancelled',cancellation_reason=_reason,cancellation_detail=case when _reason='other' then btrim(_detail) else null end,cancelled_at=now(),cancelled_by='admin' where id=_id;
end $$;
create or replace function public.admin_cancel_declaration(_id uuid) returns void language plpgsql security definer set search_path=public as $$
begin perform public.admin_guard(); raise exception 'Un motif est obligatoire. Actualisez l''application'; end $$;
create or replace function public.admin_cancellation_report() returns json language plpgsql stable security definer set search_path=public as $$
begin perform public.admin_guard();
 return json_build_object(
 'total',(select count(*) from declarations),
 'cancelled',(select count(*) from declarations where status='cancelled' and cancelled_by is distinct from 'company'),
 'not_collected',(select count(*) from declarations where status='cancelled' and cancelled_by='company'),
 'reasons',(select coalesce(json_agg(r),'[]') from (select cancellation_reason as reason,quartier,count(*) as count from declarations where status='cancelled' group by cancellation_reason,quartier order by count(*) desc) r),
 'details',(select coalesce(json_agg(r),'[]') from (select id,cancellation_reason,cancellation_detail,cancelled_at,cancelled_by from declarations where status='cancelled') r));
end $$;
-- Separate operational history API: no household PII survives cancellation.
create or replace function public.tour_incident_history(_tour uuid) returns setof public.tour_incidents language plpgsql stable security definer set search_path=public as $$
begin
 if not public.owns_tour(_tour,auth.uid()) and not public.has_role(auth.uid(),'admin') then raise exception 'Accès interdit'; end if;
 return query select * from tour_incidents where tour_id=_tour order by created_at desc;
end $$;
revoke all on function public.cancellation_guard(),public.cancel_declaration(uuid),public.cancel_declaration(uuid,text,text),public.report_stop_incident(uuid,text,text),public.household_collector_contact(uuid),public.admin_cancel_declaration(uuid,text,text),public.admin_cancellation_report(),public.tour_incident_history(uuid) from public,anon;
grant execute on function public.cancel_declaration(uuid),public.cancel_declaration(uuid,text,text),public.report_stop_incident(uuid,text,text),public.household_collector_contact(uuid),public.admin_cancel_declaration(uuid,text,text),public.admin_cancellation_report(),public.tour_incident_history(uuid) to authenticated;
commit;
