// @vitest-environment node
import { readFileSync } from 'node:fs';
import { PGlite } from '@electric-sql/pglite';
import { beforeAll, afterAll, describe, expect, it } from 'vitest';
import type { RegistrationOverview } from '@/lib/admin-registrations';

const db = new PGlite();
const admin = '11111111-1111-4111-8111-111111111111';
const household = '22222222-2222-4222-8222-222222222222';
const company = '33333333-3333-4333-8333-333333333333';
beforeAll(async () => {
  await db.exec(`create role anon; create role authenticated; create schema auth;
    create table auth.users(id uuid primary key, created_at timestamptz not null, email text);
    create table public.user_roles(user_id uuid, role text);
    create function auth.uid() returns uuid language sql as $$select nullif(current_setting('test.uid',true),'')::uuid$$;
    create function public.has_role(id uuid, wanted text) returns boolean language sql as $$select exists(select 1 from user_roles where user_id=id and role=wanted)$$;
    grant usage on schema public,auth to authenticated,anon;
    grant execute on function public.has_role(uuid,text) to authenticated;`);
  await db.query(`insert into auth.users values
    ($1,now()-interval '100 days','private@example.com'),
    ($2,((now() at time zone 'UTC')::date)::timestamp at time zone 'UTC','household@example.com'),
    ($3,((now() at time zone 'UTC')::date-6)::timestamp at time zone 'UTC','company@example.com');`, [admin, household, company]);
  await db.query(`insert into user_roles values ($1,'admin'),($2,'household'),($2,'admin'),($3,'company');`, [admin, household, company]);
  const sql = readFileSync(new URL('../../db/admin-registration-overview.sql', import.meta.url), 'utf8');
  await db.exec(sql); await db.exec(sql);
}, 30000);
afterAll(async () => { await db.close(); });
async function signIn(id: string) { await db.query("select set_config('test.uid',$1,false)", [id]); }
async function overview(days: number | null = 7) { return (await db.query<{ data: RegistrationOverview }>('select admin_registration_overview($1) as data', [days])).rows[0]?.data; }
describe('statistiques des inscriptions', () => {
  it('compte une fois le compte ménage également administrateur', async () => {
    await signIn(admin); const data = await overview();
    expect(data?.total).toBe(2); expect(data?.households).toBe(1); expect(data?.companies).toBe(1);
  });
  it('inclut exactement 7 jours UTC et conserve les jours sans inscription', async () => {
    await signIn(admin); const data = await overview();
    expect(data?.daily).toHaveLength(7); expect(data?.daily[0]?.total).toBe(1); expect(data?.daily[6]?.total).toBe(1);
    expect(data?.daily[1]?.total).toBe(0);
  });
  it('borne la période à 7, 30 ou 90 jours', async () => {
    await signIn(admin);
    for (const days of [7,30,90]) expect((await overview(days))?.daily).toHaveLength(days);
    for (const days of [0,8,365,null]) await expect(overview(days)).rejects.toThrow('Période invalide');
  });
  it('refuse un compte entreprise et un visiteur', async () => {
    for (const id of [company,'']) { await signIn(id); await expect(overview()).rejects.toThrow('réservé'); }
    await db.exec('set role anon');
    try { await expect(overview()).rejects.toThrow('permission denied'); } finally { await db.exec('reset role'); }
  });
  it('ne retourne ni identité ni identifiant et autorise le rôle authenticated', async () => {
    await signIn(admin); await db.exec('set role authenticated');
    try {
      const data = await overview();
      expect(Object.keys(data ?? {}).sort()).toEqual(['companies','daily','from','generated_at','households','others','to','total']);
      expect(JSON.stringify(data)).not.toContain('@example.com'); expect(JSON.stringify(data)).not.toContain(household);
    } finally { await db.exec('reset role'); }
  });
});