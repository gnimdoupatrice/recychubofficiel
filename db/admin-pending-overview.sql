-- Suivi administrateur des gisements en attente, à activer sur la base externe.
-- Lecture uniquement : aucune affectation, annulation ou relance automatique.
begin;
create or replace function public.admin_pending_overview()
returns jsonb language plpgsql stable security definer set search_path = public as $$
begin
  if auth.uid() is null or not public.has_role(auth.uid(), 'admin') then
    raise exception 'Accès réservé à l''administrateur';
  end if;
  return jsonb_build_object(
    'generated_at', now(),
    'declarations', coalesce((select jsonb_agg(row_data order by created_at, id) from (
      select d.id, d.material_id, d.estimated_kg, d.quartier, d.created_at,
        left(ltrim(coalesce(d.note, '')), 5) = '[DON]' as donation
      from public.declarations d where d.status = 'pending'
    ) row_data), '[]'::jsonb),
    'collectors', coalesce((select jsonb_agg(row_data order by name, id) from (
      select c.id, c.name, coalesce(p.phone, '') as phone
      from public.companies c left join public.profiles p on p.id = c.id
      where exists(select 1 from public.user_roles r where r.user_id = c.id and r.role = 'company')
    ) row_data), '[]'::jsonb),
    'tours', coalesce((select jsonb_agg(row_data order by tour_date, id) from (
      select t.id, t.company_id, t.tour_date, t.zone
      from public.tours t where t.status = 'planned'
        and t.tour_date >= (now() at time zone 'UTC')::date
        and exists(select 1 from public.user_roles r where r.user_id = t.company_id and r.role = 'company')
    ) row_data), '[]'::jsonb)
  );
end $$;
revoke all on function public.admin_pending_overview() from public, anon;
grant execute on function public.admin_pending_overview() to authenticated;
commit;