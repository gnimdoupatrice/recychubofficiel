// @vitest-environment node
import { readFileSync } from 'node:fs';
import { PGlite } from '@electric-sql/pglite';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
const db = new PGlite();
const admin = '11111111-1111-4111-8111-111111111111';
const target = '22222222-2222-4222-8222-222222222222';
const other = '33333333-3333-4333-8333-333333333333';
async function login(id: string) { await db.query("select set_config('test.uid',$1,false)", [id]); }
beforeAll(async () => {
 await db.exec(`
 create role anon; create role authenticated; create role service_role; create role authenticator;
 create schema auth;
 create table auth.users(id uuid primary key,email text,phone text,encrypted_password text,raw_user_meta_data jsonb,banned_until timestamptz);
 create table auth.sessions(user_id uuid); create table auth.identities(user_id uuid); create table auth.refresh_tokens(user_id text);
 create function auth.uid() returns uuid language sql as $$select nullif(current_setting('test.uid',true),'')::uuid$$;
 create type app_role as enum ('household','company','admin');
 create table user_roles(user_id uuid,role app_role);
 create table profiles(id uuid primary key,full_name text,phone text,address text,quartier text,city text);
 create table companies(id uuid primary key,name text,description text,city text);
 create table company_prices(company_id uuid references companies(id),price numeric);
 create table declarations(user_id uuid,status text,address text,note text,target_company_id uuid);
 create table tours(company_id uuid,status text,note text);
 create table account_role_events(id uuid primary key default gen_random_uuid(),target_id uuid references auth.users(id),actor_id uuid references auth.users(id));
 create function has_role(_user_id uuid,_role app_role) returns boolean language sql security definer set search_path=public as $$select exists(select 1 from user_roles where user_id=_user_id and role=_role)$$;
 grant usage on schema public,auth to authenticated,anon;
 `);
 for (const file of ['admin-account-status.sql','admin-contact.sql','admin-account-delete.sql']) {
   const sql = readFileSync(new URL(`../../db/${file}`, import.meta.url), 'utf8'); await db.exec(sql); await db.exec(sql);
 }
}, 30000);
beforeEach(async () => {
 await db.exec('reset role; truncate site_message_records,account_deletion_audit,account_states,account_status_events,account_role_events,company_prices,companies,profiles,user_roles,declarations,tours,auth.users,auth.sessions,auth.identities,auth.refresh_tokens');
 for (const id of [admin,target,other]) {
   await db.query("insert into auth.users(id,email,encrypted_password,raw_user_meta_data) values($1,$2,'hash','{}')", [id, `${id}@example.invalid`]);
   await db.query("insert into profiles values($1,'Test',$2,'adresse','quartier','Kara')", [id,id]);
 }
 await db.query("insert into user_roles values($1,'admin'),($2,'household'),($3,'household')", [admin,target,other]);
 await login(admin);
});
afterAll(async () => { await db.close(); });
describe('messages internes privés', () => {
 it('réserve l’envoi à un admin actif', async () => {
   for (const id of [target,'']) { await login(id); await expect(db.query("select admin_send_message($1,'Bonjour')", [other])).rejects.toThrow('réservé'); }
   await login(admin); await db.query("select admin_set_account_status($1,'active','suspended','test')", [target]);
   await expect(db.query("select admin_send_message($1,'Bonjour')", [target])).rejects.toThrow('indisponible');
 });
 it('refuse un message vide ou trop long', async () => {
   for (const text of ['', ' ', 'a'.repeat(2001)]) await expect(db.query('select admin_send_message($1,$2)', [target,text])).rejects.toThrow('2 000');
   await db.query('select admin_send_message($1,$2)', [target,'a'.repeat(2000)]);
 });
 it('seul le destinataire peut lire et marquer comme lu ; un admin ne peut pas fabriquer l’accusé', async () => {
   const id = (await db.query<{ id: string }>("select admin_send_message($1,'Bonjour') as id", [target])).rows[0]!.id;
   await expect(db.query('select read_site_message($1)', [id])).rejects.toThrow('introuvable');
   await login(other); await expect(db.query('select * from site_messages($1)', [target])).rejects.toThrow('refusé');
   await db.exec('set role authenticated'); expect((await db.query('select * from site_message_records')).rows).toHaveLength(0); await db.exec('reset role');
   await login(target); expect((await db.query('select * from site_messages($1)', [target])).rows).toHaveLength(1);
   await db.query('select read_site_message($1)', [id]);
   const first = (await db.query<{ read_at: Date }>('select read_at from site_message_records')).rows[0]!.read_at;
   await db.query('select read_site_message($1)', [id]);
   expect((await db.query('select read_at from site_message_records')).rows[0]).toEqual({ read_at: first });
 });
 it('refuse les écritures directes', async () => {
   await db.exec('set role authenticated');
   await expect(db.query("insert into site_message_records(recipient_id,sender_id,body) values($1,$2,'Bonjour')", [target,admin])).rejects.toThrow('permission denied');
   await db.exec('reset role');
 });
});
describe('suppression définitive sans perte d’historique', () => {
 it('protège l’admin et refuse un non-admin', async () => {
   await expect(db.query("select admin_prepare_account_deletion($1,'test')", [admin])).rejects.toThrow('administrateur');
   await login(target); await expect(db.query("select admin_prepare_account_deletion($1,'test')", [other])).rejects.toThrow('réservé');
 });
 it('bloque toute déclaration, même terminée ou ciblant l’entreprise, et toute tournée', async () => {
   for (const kind of ['owner','target','tour']) {
     if (kind === 'owner') await db.query("insert into declarations(user_id,status) values($1,'collected')", [target]);
     if (kind === 'target') await db.query("insert into declarations(user_id,target_company_id,status) values($1,$2,'pending')", [other,target]);
     if (kind === 'tour') await db.query("insert into tours(company_id,status) values($1,'done')", [target]);
     await expect(db.query("select admin_prepare_account_deletion($1,'test')", [target])).rejects.toThrow('Historique');
     await db.exec('truncate declarations,tours');
   }
 });
 it('prépare une seule fois, bloque l’accès puis nettoie les tables publiques à la suppression Auth', async () => {
   await db.query("insert into companies values($1,'Test','','')", [target]); await db.query('insert into company_prices values($1,50)', [target]);
   await db.query("select admin_send_message($1,'Bonjour')", [target]);
   await db.query("select admin_prepare_account_deletion($1,'Compte test')", [target]);
   await db.query("select admin_prepare_account_deletion($1,'Compte test')", [target]);
   await login(target); await expect(db.query('select check_account_access()')).rejects.toThrow('anonymisé');
   await login(admin); await db.query('delete from auth.users where id=$1', [target]); // Simulates Auth Admin API lifecycle only.
   expect((await db.query('select * from profiles where id=$1', [target])).rows).toHaveLength(0);
   expect((await db.query('select * from company_prices')).rows).toHaveLength(0);
   expect((await db.query('select * from site_message_records')).rows).toHaveLength(0);
   expect((await db.query('select * from account_status_events')).rows).toHaveLength(1);
   expect((await db.query('select * from account_deletion_audit where deleted_at is not null')).rows).toHaveLength(1);
 });
 it('recontrôle l’historique dans la transaction Auth, même après préparation', async () => {
   await db.query("select admin_prepare_account_deletion($1,'Compte test')", [target]);
   await db.query("insert into declarations(user_id,status) values($1,'collected')", [target]);
   await expect(db.query('delete from auth.users where id=$1', [target])).rejects.toThrow('protégé');
   expect((await db.query('select * from auth.users where id=$1', [target])).rows).toHaveLength(1);
 });
});