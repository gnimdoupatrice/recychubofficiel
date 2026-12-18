-- Activité, PAS visites : cohorte de déclarations créées pendant la période, état actuel.
-- Après admin-account-status.sql ; activer aussi admin-registration-overview.sql.
begin;
create index if not exists declarations_activity_created_idx on public.declarations(created_at);
create or replace function public.admin_activity_overview(_days integer default 30)
returns jsonb language plpgsql stable security definer set search_path=public as $$
declare first_day date; last_day date := (now() at time zone 'UTC')::date; result jsonb;
begin
 if auth.uid() is null or not public.account_is_active(auth.uid()) or not public.has_role(auth.uid(),'admin') then raise exception 'Accès réservé à un administrateur actif'; end if;
 if _days is null or _days not in (7,30,90) then raise exception 'Période invalide'; end if;
 first_day := last_day-(_days-1);
 with cohort as (
 select * from declarations where created_at >= first_day::timestamp at time zone 'UTC' and created_at < (last_day+1)::timestamp at time zone 'UTC'
 ), daily as (
 select day::date as day,count(c.id) as declarations,count(c.id) filter(where c.status='collected') as collected
 from generate_series(first_day::timestamp,last_day::timestamp,interval '1 day') day
 left join cohort c on (c.created_at at time zone 'UTC')::date=day::date group by day
 )
 select jsonb_build_object('generated_at',now(), 'declarations',count(*),
 'collected',count(*) filter(where status='collected'), 'pending',count(*) filter(where status='pending'),
 'cancelled',count(*) filter(where status='cancelled'), 'donations',count(*) filter(where ltrim(coalesce(note,'')) like '[DON]%'),
 'kilograms',coalesce(sum(collected_kg) filter(where status='collected'),0),
 'paid',coalesce(sum(case when ltrim(coalesce(note,'')) like '[DON]%' then 0 else collected_kg*price_per_kg end) filter(where status='collected'),0),
 'daily',(select jsonb_agg(jsonb_build_object('day',day,'declarations',declarations,'collected',collected) order by day) from daily)) into result from cohort;
 return result;
end $$;
revoke all on function public.admin_activity_overview(integer) from public,anon;
grant execute on function public.admin_activity_overview(integer) to authenticated;
notify pgrst,'reload schema';
commit;
