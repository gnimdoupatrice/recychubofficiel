-- Gestion des rôles — à exécuter sur la base externe après le SQL de supervision.
-- Préserve l'authentification téléphone et les rôles dans user_roles.
begin;

create table if not exists public.account_role_events (
  id uuid primary key default gen_random_uuid(),
  target_id uuid not null references auth.users(id),
  actor_id uuid not null references auth.users(id),
  previous_roles text[] not null,
  next_roles text[] not null,
  reason text not null check (length(btrim(reason)) between 3 and 300),
  created_at timestamptz not null default now()
);
grant select on public.account_role_events to authenticated;
grant all on public.account_role_events to service_role;
revoke all on public.account_role_events from anon;
revoke insert, update, delete on public.account_role_events from authenticated;
alter table public.account_role_events enable row level security;
drop policy if exists "Admins read role audit" on public.account_role_events;
create policy "Admins read role audit" on public.account_role_events
  for select to authenticated using ((select public.has_role(auth.uid(), 'admin')));
create index if not exists account_role_events_target_idx
  on public.account_role_events(target_id, created_at desc);

-- Le client ne doit jamais pouvoir s'attribuer des privilèges directement.
-- L'inscription existante continue d'écrire via son déclencheur SECURITY DEFINER.
revoke insert, update, delete on public.user_roles from authenticated, anon;

create or replace function public.admin_set_account_role(
  _id uuid, _role text, _expected_roles text[], _reason text
) returns void language plpgsql security definer set search_path = public as $$
declare
  previous text[];
  expected text[];
  following text[];
  p public.profiles;
begin
  -- Sérialise les changements, y compris deux retraits d'admins simultanés.
  perform pg_advisory_xact_lock(81240307);
  if auth.uid() is null or not public.has_role(auth.uid(), 'admin') then
    raise exception 'Accès réservé à l''administrateur';
  end if;
  if _role is null or _role not in ('household', 'company', 'admin') then
    raise exception 'Rôle invalide';
  end if;
  if _reason is null or length(btrim(_reason)) not between 3 and 300 then
    raise exception 'Indiquez un motif de 3 à 300 caractères';
  end if;
  if _id = auth.uid() then
    raise exception 'Un autre administrateur doit modifier votre rôle';
  end if;
  select * into p from public.profiles where id = _id for update;
  if not found then raise exception 'Compte introuvable'; end if;
  select coalesce(array_agg(role::text order by role::text), '{}'::text[])
    into previous from public.user_roles where user_id = _id;
  select coalesce(array_agg(v order by v), '{}'::text[]) into expected
    from unnest(_expected_roles) as v;
  if _expected_roles is null or previous is distinct from expected then
    raise exception 'Les rôles ont changé. Actualisez le compte';
  end if;
  if _role <> 'admin' and 'admin' = any(previous) and
    (select count(distinct user_id) from public.user_roles where role = 'admin') <= 1 then
    raise exception 'Impossible de retirer le dernier administrateur';
  end if;

  if _role = 'admin' then
    -- L'administration est un privilège ajouté au métier existant.
    insert into public.user_roles(user_id, role) values (_id, 'admin') on conflict do nothing;
  else
    if _role = 'company' and not ('company' = any(previous)) then
      if exists(select 1 from public.declarations where user_id = _id and status in ('pending', 'scheduled')) then
        raise exception 'Clôturez les déclarations actives avant de changer de métier';
      end if;
      if nullif(btrim(p.full_name), '') is null then
        raise exception 'Renseignez le nom du compte avant de créer l''entreprise';
      end if;
      insert into public.companies(id, name, city) values (_id, p.full_name, p.city)
        on conflict (id) do nothing;
    end if;
    if _role = 'household' and 'company' = any(previous) and
      exists(select 1 from public.tours where company_id = _id and status = 'planned') then
      raise exception 'Clôturez les tournées actives avant de changer de métier';
    end if;
    -- Ne supprime ni historiques, ni prix, ni fiche entreprise.
    delete from public.user_roles where user_id = _id;
    if _role = 'company' then
      insert into public.user_roles(user_id, role) values (_id, 'company');
    else
      insert into public.user_roles(user_id, role) values (_id, 'household');
    end if;
  end if;
  select coalesce(array_agg(role::text order by role::text), '{}'::text[])
    into following from public.user_roles where user_id = _id;
  if following is distinct from previous then
    insert into public.account_role_events(target_id, actor_id, previous_roles, next_roles, reason)
      values (_id, auth.uid(), previous, following, btrim(_reason));
  end if;
end $$;

create or replace function public.admin_account_role_history(_id uuid)
returns json language plpgsql stable security definer set search_path = public as $$
begin
  if auth.uid() is null or not public.has_role(auth.uid(), 'admin') then
    raise exception 'Accès réservé à l''administrateur';
  end if;
  return coalesce((select json_agg(e) from (
    select a.id, a.previous_roles, a.next_roles, a.reason, a.created_at,
      coalesce(nullif(p.full_name, ''), 'Administrateur') as actor_name
    from public.account_role_events a left join public.profiles p on p.id = a.actor_id
    where a.target_id = _id order by a.created_at desc limit 50
  ) e), '[]'::json);
end $$;

revoke all on function public.admin_set_account_role(uuid, text, text[], text),
  public.admin_account_role_history(uuid) from public, anon;
grant execute on function public.admin_set_account_role(uuid, text, text[], text),
  public.admin_account_role_history(uuid) to authenticated;
commit;