// @vitest-environment node
import { readFileSync } from 'node:fs';
import { PGlite } from '@electric-sql/pglite';
import { beforeAll, afterAll, beforeEach, it, expect } from 'vitest';
import type { VisitorOverview } from '@/lib/visitor-audience';
const db = new PGlite();
const admin = '11111111-1111-4111-8111-111111111111';
const user = '22222222-2222-4222-8222-222222222222';
const other = '33333333-3333-4333-8333-333333333333';
const visit = '44444444-4444-4444-8444-444444444444';
const view = '55555555-5555-4555-8555-555555555555';
const view2 = '66666666-6666-4666-8666-666666666666';
async function login(id = '') { await db.query("select set_config('test.uid',$1,false)", [id]); }
async function pulse(seconds = 0, page = '/', id = view, session = visit) { return db.query('select record_site_visit($1,$2,$3,$4,$5,$6)', [session,id,page,'direct','mobile',seconds]); }
async function overview(days = 7) { await login(admin); return (await db.query<{ data: VisitorOverview }>('select admin_visitor_overview($1) as data', [days])).rows[0]?.data; }
beforeAll(async () => {
  await db.exec(`create role anon; create role authenticated; create role service_role; create schema auth;
  create function auth.uid() returns uuid language sql as $$select nullif(current_setting('test.uid',true),'')::uuid$$;
  create function account_is_active(id uuid) returns boolean language sql as $$select $1 <> '${other}'::uuid$$;
  create function has_role(id uuid,role text) returns boolean language sql as $$select $1='${admin}'::uuid and $2='admin'$$;
  grant usage on schema public,auth to anon,authenticated;`);
  const sql = readFileSync(new URL('../../db/visitor-audience.sql', import.meta.url), 'utf8');
  await db.exec(sql); await db.exec(sql);
}, 30000);
beforeEach(async () => { await db.exec('reset role; delete from site_visit_views; delete from site_connected_days;'); await login(); });
afterAll(async () => db.close());
it('counts one visit with two pages and cumulative time, without identifying anonymous accounts', async () => {
  await pulse(); await pulse(0, '/prix', view2);
  await db.exec("update site_visit_views set created_at=now()-interval '120 seconds'");
  await pulse(10); await pulse(10); await pulse(20, '/prix', view2); await pulse(3);
  const data = await overview();
  expect(data?.visits).toBe(1); expect(data?.views).toBe(2); expect(data?.average_seconds).toBe(30); expect(data?.connected_accounts).toBe(0);
  expect(data?.daily).toHaveLength(7); expect(data?.pages).toHaveLength(2);
});
it('derives connected accounts from the authenticated caller and deduplicates them across visits', async () => {
  await login(user); await pulse(); await pulse(0, '/prix', view2, other);
  const data = await overview(); expect(data?.visits).toBe(2); expect(data?.connected_accounts).toBe(1); expect(data?.active_accounts).toBe(1);
  expect(JSON.stringify(data)).not.toContain(user);
});
it('rejects invalid, private, oversized and inconsistent measurements and caps forged duration', async () => {
  await expect(pulse(0, '/admin')).rejects.toThrow('invalide');
  await expect(pulse(-1)).rejects.toThrow('invalide');
  await expect(pulse(86401)).rejects.toThrow('invalide');
  await pulse(80000);
  expect((await overview())?.average_seconds).toBeLessThan(5);
  await login(); await expect(pulse(0,'/prix')).rejects.toThrow('incohérente');
  await expect(db.query('select record_site_visit($1,$2,$3,$4,$5,$6)', [visit,view2,'/','https://x.test/path?phone=123','mobile',0])).rejects.toThrow('invalide');
});
it('excludes suspended accounts and administrators from collection', async () => {
  await login(other); await pulse(); await login(admin); await pulse();
  expect((await overview())?.visits).toBe(0);
});
it('bounds periods and rejects ordinary, anonymous and inactive access', async () => {
  await pulse(); await db.exec("update site_visit_views set created_at=now()-interval '100 days',last_seen=now()-interval '100 days'");
  expect((await overview(90))?.visits).toBe(0);
  await expect(overview(8)).rejects.toThrow('Période invalide');
  for (const id of ['', user, other]) { await login(id); await expect(db.query('select admin_visitor_overview(7)')).rejects.toThrow('réservé'); }
});
it('allows public ingestion but no table reads and no non-admin report access', async () => {
  await login(); await db.exec('set role anon'); await pulse();
  await expect(db.query('select * from site_visit_views')).rejects.toThrow('permission denied');
  await expect(db.query('select * from site_connected_days')).rejects.toThrow('permission denied');
  await expect(db.query('select admin_visitor_overview(7)')).rejects.toThrow('permission denied');
  await db.exec('reset role');
  expect((await overview())?.views).toBe(1);
});
