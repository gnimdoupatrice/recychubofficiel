-- Base externe : après admin-account-status.sql. Activation manuelle uniquement.
begin;
create table if not exists public.weight_corrections (
  request_id uuid primary key, declaration_id uuid not null references public.declarations(id),
  company_id uuid not null, old_kg numeric not null, new_kg numeric not null,
  old_price numeric not null, new_price numeric not null, reason text not null,
  created_at timestamptz not null default now()
);
create index if not exists weight_corrections_declaration_idx on public.weight_corrections(declaration_id);
create index if not exists weight_corrections_company_idx on public.weight_corrections(company_id);
grant select on public.weight_corrections to authenticated;
grant all on public.weight_corrections to service_role;
alter table public.weight_corrections enable row level security;
drop policy if exists "Private weighing audit" on public.weight_corrections;
create policy "Private weighing audit" on public.weight_corrections for select to authenticated using (
 public.account_is_active(auth.uid()) and (company_id=auth.uid() or public.has_role(auth.uid(),'admin') or exists (
 select 1 from public.declarations d where d.id=declaration_id and d.user_id=auth.uid()))
);
create or replace function public.correct_stop_weight(_request uuid, _id uuid, _kg numeric, _price numeric, _old_kg numeric, _old_price numeric, _reason text)
returns void language plpgsql security definer set search_path=public as $$
declare d public.declarations; t public.tours; previous public.weight_corrections;
begin
 if auth.uid() is null or not public.account_is_active(auth.uid()) or not public.has_role(auth.uid(),'company') then raise exception 'Entreprise active requise'; end if;
 if _request is null or _kg is null or _kg<=0 or _kg::text in ('NaN','Infinity','-Infinity') or _price is null or _price<0 or _price::text in ('NaN','Infinity','-Infinity') or _reason is null or length(trim(_reason)) not between 3 and 300 then raise exception 'Poids, prix ou motif invalide'; end if;
 -- Serialize with tour closure, then lock the stop. Ownership is checked in both paths.
 select * into t from tours where id=(select tour_id from declarations where id=_id) for update;
 if not found or t.company_id<>auth.uid() then raise exception 'Collecte inaccessible'; end if;
 select * into d from declarations where id=_id for update;
 select * into previous from weight_corrections where request_id=_request;
 if found then
  if previous.company_id=auth.uid() and previous.declaration_id=_id and previous.new_kg=_kg and previous.new_price=_price and previous.reason=trim(_reason) then return; end if;
  raise exception 'Demande déjà utilisée';
 end if;
 if t.status<>'planned' or d.status<>'collected' then raise exception 'Rectification autorisée uniquement sur une collecte pesée et une tournée en cours'; end if;
 if d.collected_kg is distinct from _old_kg or d.price_per_kg is distinct from _old_price then raise exception 'La pesée a changé. Actualisez avant de corriger'; end if;
 if ltrim(coalesce(d.note,'')) like '[DON]%' and _price<>0 then raise exception 'Un don reste sans paiement'; end if;
 insert into weight_corrections values (_request,_id,auth.uid(),d.collected_kg,_kg,d.price_per_kg,_price,trim(_reason),now());
 update declarations set collected_kg=_kg,price_per_kg=_price where id=_id;
end $$;
revoke all on function public.correct_stop_weight(uuid,uuid,numeric,numeric,numeric,numeric,text) from public,anon;
grant execute on function public.correct_stop_weight(uuid,uuid,numeric,numeric,numeric,numeric,text) to authenticated;
notify pgrst,'reload schema';
commit;
