-- Statistiques d'inscription uniquement : ne mesure ni visites ni conversion.
-- À exécuter manuellement sur la base externe. Aucune donnée personnelle retournée.
begin;
create or replace function public.admin_registration_overview(_days integer default 30)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare
  first_day date;
  last_day date := (now() at time zone 'UTC')::date;
  result jsonb;
begin
  if auth.uid() is null or not public.has_role(auth.uid(), 'admin') then
    raise exception 'Accès réservé à l''administrateur';
  end if;
  if _days is null or _days not in (7, 30, 90) then
    raise exception 'Période invalide';
  end if;
  first_day := last_day - (_days - 1);
  with accounts as (
    select u.id, (u.created_at at time zone 'UTC')::date as day,
      case
        when exists(select 1 from public.user_roles r where r.user_id=u.id and r.role='company') then 'company'
        when exists(select 1 from public.user_roles r where r.user_id=u.id and r.role='household') then 'household'
        else 'other'
      end as business_role
    from auth.users u
    where u.created_at >= first_day::timestamp at time zone 'UTC'
      and u.created_at < (last_day + 1)::timestamp at time zone 'UTC'
  ), daily as (
    select d::date as day, count(a.id) as total,
      count(a.id) filter(where business_role='household') as households,
      count(a.id) filter(where business_role='company') as companies,
      count(a.id) filter(where business_role='other') as others
    from generate_series(first_day::timestamp, last_day::timestamp, interval '1 day') d
    left join accounts a on a.day=d::date
    group by d
  )
  select jsonb_build_object(
    'generated_at', now(), 'from', first_day, 'to', last_day,
    'total', coalesce(sum(total),0), 'households', coalesce(sum(households),0),
    'companies', coalesce(sum(companies),0), 'others', coalesce(sum(others),0),
    'daily', jsonb_agg(jsonb_build_object('day', day, 'total', total,
      'households', households, 'companies', companies, 'others', others) order by day)
  ) into result from daily;
  return result;
end $$;
revoke all on function public.admin_registration_overview(integer) from public, anon;
grant execute on function public.admin_registration_overview(integer) to authenticated;
notify pgrst, 'reload schema';
commit;