-- Base externe : après admin-account-status.sql. Activation manuelle uniquement.
-- Aucun nom, téléphone, adresse, IP, URL complète ou contenu de formulaire.
begin;
create table if not exists public.site_visit_views (
 id uuid primary key, visit_id uuid not null, path text not null,
 source text not null, device text not null,
 created_at timestamptz not null default now(), last_seen timestamptz not null default now(),
 active_seconds integer not null default 0 check(active_seconds between 0 and 86400)
);
grant all on public.site_visit_views to service_role;
revoke all on public.site_visit_views from anon,authenticated;
alter table public.site_visit_views enable row level security;
create index if not exists site_visit_views_created_idx on public.site_visit_views(created_at);
create index if not exists site_visit_views_visit_idx on public.site_visit_views(visit_id);
create index if not exists site_visit_views_seen_idx on public.site_visit_views(last_seen);
create table if not exists public.site_connected_days (
 day date not null, account_key text not null, last_seen timestamptz not null default now(),
 primary key(day,account_key)
);
grant all on public.site_connected_days to service_role;
revoke all on public.site_connected_days from anon,authenticated;
alter table public.site_connected_days enable row level security;
create index if not exists site_connected_days_seen_idx on public.site_connected_days(last_seen);

-- Écriture publique uniquement, aucun retour de données privées.
-- UUID aléatoires de visite et de page = capacités d’écriture, jamais des identifiants d’utilisateur.
create or replace function public.record_site_visit(_visit uuid,_view uuid,_path text,_source text,_device text,_seconds integer)
returns void language plpgsql security definer set search_path=public as $$
declare existing public.site_visit_views; current_user_id uuid := auth.uid();
begin
 if _visit is null or _view is null or _path is null or _path not in ('/','/auth','/declarer','/prix','/tableau-de-bord','/tournees/:id')
 or _device is null or _device not in ('mobile','tablet','desktop') or _seconds is null or _seconds not between 0 and 86400
 or _source is null or length(_source)>128 or _source !~ '^[a-z0-9.-]+$' then raise exception 'Mesure invalide'; end if;
 if current_user_id is not null then
  if not public.account_is_active(current_user_id) then return; end if;
  if public.has_role(current_user_id,'admin') then return; end if;
 end if;
 insert into site_visit_views(id,visit_id,path,source,device) values(_view,_visit,_path,_source,_device) on conflict(id) do nothing;
 select * into existing from site_visit_views where id=_view for update;
 if existing.visit_id<>_visit or existing.path<>_path or existing.device<>_device or existing.source<>_source then raise exception 'Mesure incohérente'; end if;
 if existing.created_at < now()-interval '24 hours' then return; end if;
 -- Une répétition ne double pas le temps ; une valeur supérieure au temps écoulé est plafonnée.
 update site_visit_views set active_seconds=greatest(active_seconds,least(_seconds,greatest(0,floor(extract(epoch from now()-created_at)))::integer)),last_seen=now() where id=_view;
 if current_user_id is not null then
  insert into site_connected_days(day,account_key) values((now() at time zone 'UTC')::date,md5(current_user_id::text||':recychub-audience'))
  on conflict(day,account_key) do update set last_seen=now();
 end if;
end $$;
revoke all on function public.record_site_visit(uuid,uuid,text,text,text,integer) from public;
grant execute on function public.record_site_visit(uuid,uuid,text,text,text,integer) to anon,authenticated;

create or replace function public.admin_visitor_overview(_days integer default 30)
returns jsonb language plpgsql stable security definer set search_path=public as $$
declare first_day date; last_day date := (now() at time zone 'UTC')::date; result jsonb;
begin
 if auth.uid() is null or not public.account_is_active(auth.uid()) or not public.has_role(auth.uid(),'admin') then raise exception 'Accès réservé à un administrateur actif'; end if;
 if _days is null or _days not in (7,30,90) then raise exception 'Période invalide'; end if;
 first_day := last_day-(_days-1);
 with views as (
  select * from site_visit_views where created_at >= (first_day::timestamp at time zone 'UTC') and created_at < ((last_day+1)::timestamp at time zone 'UTC')
 ), visits as (
  select visit_id,min(created_at) as started_at,sum(active_seconds) as seconds,
   (array_agg(source order by created_at,id))[1] as source,(array_agg(device order by created_at,id))[1] as device,max(last_seen) as last_seen
  from views group by visit_id
 ), daily as (
  select day::date as day,count(distinct v.visit_id) as visits,count(v.id) as views
  from generate_series(first_day::timestamp,last_day::timestamp,interval '1 day') day
  left join views v on (v.created_at at time zone 'UTC')::date=day::date group by day
 ), pages as (
  select path,count(*) as views,round(avg(active_seconds),1) as average_seconds from views group by path order by count(*) desc,path
 ), sources as (select source,count(*) as visits from visits group by source order by count(*) desc,source),
 devices as (select device,count(*) as visits from visits group by device order by count(*) desc,device)
 select jsonb_build_object('generated_at',now(), 'visits',(select count(*) from visits), 'views',(select count(*) from views),
 'average_seconds',coalesce((select round(avg(seconds),1) from visits),0),
 'active_visits',(select count(*) from visits where last_seen>=now()-interval '60 seconds'),
 'connected_accounts',(select count(distinct account_key) from site_connected_days where day between first_day and last_day),
 'active_accounts',(select count(distinct account_key) from site_connected_days where day between first_day and last_day and last_seen>=now()-interval '60 seconds'),
 'daily',(select jsonb_agg(to_jsonb(daily) order by day) from daily),
 'pages',coalesce((select jsonb_agg(to_jsonb(pages)) from pages),'[]'::jsonb),
 'sources',coalesce((select jsonb_agg(to_jsonb(sources)) from sources),'[]'::jsonb),
 'devices',coalesce((select jsonb_agg(to_jsonb(devices)) from devices),'[]'::jsonb)) into result;
 return result;
end $$;
revoke all on function public.admin_visitor_overview(integer) from public,anon;
grant execute on function public.admin_visitor_overview(integer) to authenticated;
notify pgrst,'reload schema';
commit;
