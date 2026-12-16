-- Base externe existante. Activer après le schéma initial.
-- Créer le bucket PRIVÉ declaration-photos via Storage API (voir docs/declaration-photos.md).
-- Ne réécrit aucune déclaration historique. Aucun changement de prix.
begin;
alter table public.declarations add column if not exists photo_path text;
alter table public.declarations add column if not exists target_company_id uuid references public.companies(id);
create index if not exists declarations_target_idx on public.declarations(target_company_id,status);
create index if not exists declarations_photo_idx on public.declarations(photo_path);

-- Account-status SQL is optional; when activated it also protects Storage.
create or replace function public.photo_account_active(_id uuid) returns boolean
language plpgsql stable security definer set search_path=public as $$
declare active boolean;
begin
  if _id is null then return false; end if;
  if to_regprocedure('public.account_is_active(uuid)') is not null then
    execute 'select public.account_is_active($1)' into active using _id;
    return active;
  end if;
  return exists(select 1 from public.profiles where id=_id);
end $$;

create or replace function public.declaration_companies()
returns table(id uuid,name text) language sql stable security definer set search_path=public as $$
  select c.id,c.name from public.companies c
  where public.photo_account_active(auth.uid()) and public.has_role(auth.uid(),'household')
    and public.has_role(c.id,'company') and public.photo_account_active(c.id)
  order by c.name,c.id
$$;

-- Preserve the real legacy OUT types/order from PostgreSQL, not generated TS ordering.
do $migration$
declare result_signature text; columns_sql text; names text[];
begin
  select pg_get_function_result(p.oid), p.proargnames into result_signature,names
    from pg_proc p where p.oid=to_regprocedure('public.open_declarations()');
  if result_signature is null or names is null or cardinality(names)<>6 or
     not names @> array['city','created_at','estimated_kg','id','material_id','quartier']::text[] then
    raise exception 'Signature open_declarations incompatible : vérifier le schéma avant activation';
  end if;
  select string_agg(format('d.%I',n),',' order by ord) into columns_sql
    from unnest(names) with ordinality as cols(n,ord);
  execute format('create or replace function public.open_declarations() returns %s
    language sql stable security definer set search_path=public as $body$
      select %s from public.declarations d
      where public.photo_account_active(auth.uid()) and public.has_role(auth.uid(),''company'')
      and d.status=''pending'' and (d.target_company_id is null or d.target_company_id=auth.uid())
      order by d.created_at
    $body$',result_signature,columns_sql);
end $migration$;

create or replace function public.open_declarations_v2()
returns table(id uuid,material_id text,estimated_kg numeric,quartier text,city text,created_at timestamptz,photo_path text,targeted boolean)
language sql stable security definer set search_path=public as $$
  select d.id,d.material_id,d.estimated_kg,d.quartier,d.city,d.created_at,d.photo_path,d.target_company_id is not null
  from public.declarations d
  where public.photo_account_active(auth.uid()) and public.has_role(auth.uid(),'company')
    and d.status='pending' and (d.target_company_id is null or d.target_company_id=auth.uid())
  order by d.created_at
$$;

create or replace function public.photo_can_read(_path text) returns boolean
language sql stable security definer set search_path=public as $$
  select public.photo_account_active(auth.uid()) and exists(
    select 1 from public.declarations d where d.photo_path=_path and
    (d.user_id=auth.uid() or public.has_role(auth.uid(),'admin') or
      (public.has_role(auth.uid(),'company') and
        ((d.status='pending' and (d.target_company_id is null or d.target_company_id=auth.uid()))
          or exists(select 1 from public.tours t where t.id=d.tour_id and t.company_id=auth.uid())))))
$$;
create or replace function public.declaration_photo_path(_id uuid) returns text
language sql stable security definer set search_path=public as $$
  select d.photo_path from public.declarations d where d.id=_id and public.photo_can_read(d.photo_path)
$$;

-- A restrictive policy prevents a permissive legacy SELECT policy leaking targeted rows.
drop policy if exists "Targeted declaration isolation" on public.declarations;
create policy "Targeted declaration isolation" on public.declarations as restrictive for select to authenticated
using (target_company_id is null or user_id=auth.uid() or public.has_role(auth.uid(),'admin')
  or target_company_id=auth.uid() or exists(select 1 from public.tours t where t.id=tour_id and t.company_id=auth.uid()));

create or replace function public.guard_photo_declaration() returns trigger
language plpgsql security definer set search_path=public as $$
begin
  if TG_OP='INSERT' then
    if new.photo_path is null or new.photo_path <> new.user_id::text||'/'||new.id::text||'.jpg' then
      raise exception 'Photo obligatoire';
    end if;
    if not exists(select 1 from storage.objects where bucket_id='declaration-photos' and name=new.photo_path) then
      raise exception 'Photo non téléversée';
    end if;
    if new.target_company_id is not null and not exists(select 1 from public.companies c
      where c.id=new.target_company_id and public.has_role(c.id,'company') and public.photo_account_active(c.id)) then
      raise exception 'Entreprise indisponible';
    end if;
  elsif new.photo_path is distinct from old.photo_path or new.target_company_id is distinct from old.target_company_id then
    raise exception 'La photo et l’entreprise ne peuvent pas être modifiées après envoi';
  end if;
  if new.target_company_id is not null and new.tour_id is not null and not exists(
    select 1 from public.tours t where t.id=new.tour_id and t.company_id=new.target_company_id) then
    raise exception 'Déclaration réservée à une autre entreprise';
  end if;
  return new;
end $$;
drop trigger if exists declaration_photo_guard on public.declarations;
create trigger declaration_photo_guard before insert or update on public.declarations
for each row execute function public.guard_photo_declaration();

create or replace function public.create_photo_declaration(_row jsonb,_photo text) returns uuid
language plpgsql security definer set search_path=public as $$
declare uid uuid := auth.uid(); did uuid := (_row->>'id')::uuid; target uuid := nullif(_row->>'target_company_id','')::uuid;
begin
  if not public.photo_account_active(uid) or not public.has_role(uid,'household') then raise exception 'Accès réservé aux ménages'; end if;
  if (_row->>'user_id')::uuid is distinct from uid or did is null then raise exception 'Compte invalide'; end if;
  if _photo is null or _photo<>uid::text||'/'||did::text||'.jpg' then raise exception 'Photo obligatoire'; end if;
  if coalesce((_row->>'estimated_kg')::numeric,0)<=0 or (_row->>'estimated_kg') in ('NaN','Infinity','-Infinity')
    or coalesce(length(btrim(_row->>'quartier')),0)=0 then raise exception 'Poids et quartier obligatoires'; end if;
  -- Retries after a lost response are idempotent; never overwrite an accepted declaration.
  if exists(select 1 from public.declarations where id=did and user_id=uid) then return did; end if;
  insert into public.declarations(id,user_id,material_id,estimated_kg,quartier,city,address,note,photo_path,target_company_id)
  values(did,uid,_row->>'material_id',(_row->>'estimated_kg')::numeric,btrim(_row->>'quartier'),
    coalesce(_row->>'city','Kara'),coalesce(_row->>'address',''),coalesce(_row->>'note',''),_photo,target);
  return did;
end $$;

-- Storage policies never make this bucket public. Existing unrelated buckets keep their rules.
drop policy if exists "Declaration photo upload" on storage.objects;
create policy "Declaration photo upload" on storage.objects for insert to authenticated
with check (bucket_id='declaration-photos' and public.photo_account_active(auth.uid())
  and public.has_role(auth.uid(),'household') and split_part(name,'/',1)=auth.uid()::text
  and name ~ '^[0-9a-f-]{36}/[0-9a-f-]{36}\.jpg$');
drop policy if exists "Declaration photo retry" on storage.objects;
create policy "Declaration photo retry" on storage.objects for update to authenticated
using (bucket_id='declaration-photos' and public.photo_account_active(auth.uid()) and split_part(name,'/',1)=auth.uid()::text
  and not exists(select 1 from public.declarations d where d.photo_path=name))
with check (bucket_id='declaration-photos' and public.photo_account_active(auth.uid()) and split_part(name,'/',1)=auth.uid()::text);
drop policy if exists "Declaration photo read" on storage.objects;
create policy "Declaration photo read" on storage.objects for select to authenticated
using (bucket_id='declaration-photos' and (public.photo_can_read(name) or
  (public.photo_account_active(auth.uid()) and split_part(name,'/',1)=auth.uid()::text)));
-- Isolation also applies if the external project already has broad Storage policies.
drop policy if exists "Private declaration photo isolation" on storage.objects;
create policy "Private declaration photo isolation" on storage.objects as restrictive for select to anon,authenticated
using (bucket_id<>'declaration-photos' or public.photo_can_read(name) or
  (public.photo_account_active(auth.uid()) and split_part(name,'/',1)=auth.uid()::text));

drop policy if exists "Private declaration upload isolation" on storage.objects;
create policy "Private declaration upload isolation" on storage.objects as restrictive for insert to anon,authenticated
with check (bucket_id<>'declaration-photos' or (public.photo_account_active(auth.uid())
  and public.has_role(auth.uid(),'household') and split_part(name,'/',1)=auth.uid()::text
  and name ~ '^[0-9a-f-]{36}/[0-9a-f-]{36}\.jpg$'));
drop policy if exists "Private declaration mutation isolation" on storage.objects;
create policy "Private declaration mutation isolation" on storage.objects as restrictive for update to anon,authenticated
using (bucket_id<>'declaration-photos' or (public.photo_account_active(auth.uid())
  and split_part(name,'/',1)=auth.uid()::text and not exists(select 1 from public.declarations d where d.photo_path=name)))
with check (bucket_id<>'declaration-photos' or (public.photo_account_active(auth.uid())
  and split_part(name,'/',1)=auth.uid()::text and name ~ '^[0-9a-f-]{36}/[0-9a-f-]{36}\.jpg$'));
drop policy if exists "Private declaration deletion isolation" on storage.objects;
create policy "Private declaration deletion isolation" on storage.objects as restrictive for delete to anon,authenticated
using (bucket_id<>'declaration-photos');

revoke all on function public.declaration_companies(),public.open_declarations(),public.open_declarations_v2(),
 public.declaration_photo_path(uuid),public.create_photo_declaration(jsonb,text),public.photo_can_read(text),public.photo_account_active(uuid) from public,anon;
grant execute on function public.declaration_companies(),public.open_declarations(),public.open_declarations_v2(),
 public.declaration_photo_path(uuid),public.create_photo_declaration(jsonb,text),public.photo_can_read(text),public.photo_account_active(uuid) to authenticated;
grant execute on function public.photo_account_active(uuid), public.photo_can_read(text) to anon;
commit;
