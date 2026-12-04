// @vitest-environment node
import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

const db = new PGlite();
const admin = "11111111-1111-4111-8111-111111111111";
const target = "22222222-2222-4222-8222-222222222222";
const other = "33333333-3333-4333-8333-333333333333";
async function signIn(id: string) { await db.query("select set_config('test.uid',$1,false)", [id]); }
async function change(next: string, expected = "active", reason = "Décision de supervision") {
  return db.query("select admin_set_account_status($1,$2,$3,$4)", [target, expected, next, reason]);
}
beforeAll(async () => {
  await db.exec(`
    create role anon; create role authenticated; create role service_role; create role authenticator;
    create schema auth;
    create table auth.users(id uuid primary key,email text,phone text,encrypted_password text,raw_user_meta_data jsonb,banned_until timestamptz);
    create table auth.sessions(user_id uuid);
    create table auth.refresh_tokens(user_id text);
    create table auth.identities(user_id uuid);
    create function auth.uid() returns uuid language sql as $$select nullif(current_setting('test.uid',true),'')::uuid$$;
    create type app_role as enum ('household','company','admin');
    create table user_roles(user_id uuid,role app_role);
    create table profiles(id uuid primary key,full_name text,phone text unique,address text,quartier text,city text);
    create table companies(id uuid primary key,name text,description text,city text);
    create table declarations(user_id uuid,status text,address text,note text,collected_kg numeric,price_per_kg numeric);
    create table tours(company_id uuid,status text,note text);
    create function has_role(_user_id uuid,_role app_role) returns boolean language sql security definer set search_path=public as $$select exists(select 1 from user_roles where user_id=_user_id and role=_role)$$;
    grant usage on schema auth,public to authenticated,anon;
  `);
  const sql = readFileSync(new URL("../../db/admin-account-status.sql", import.meta.url), "utf8");
  await db.exec(sql);
  await db.exec(sql);
}, 30000);
beforeEach(async () => {
  await db.exec("reset role; truncate account_states,account_status_events,user_roles,profiles,companies,declarations,tours,auth.users,auth.sessions,auth.identities,auth.refresh_tokens");
  for (const id of [admin, target, other]) {
    await db.query("insert into auth.users(id,email,encrypted_password,raw_user_meta_data) values ($1,$2,'hash','{}')", [id, `test-${id}@example.invalid`]);
    await db.query("insert into profiles values ($1,'Test',$2,'Adresse privée','Quartier','Kara')", [id, id]);
  }
  await db.query("insert into user_roles values ($1,'admin'),($2,'household'),($3,'household')", [admin,target,other]);
  await db.query("insert into auth.sessions values ($1);", [target]);
  await db.query("insert into auth.refresh_tokens values ($1)", [target]);
  await db.query("insert into auth.identities values ($1)", [target]);
  await signIn(admin);
});
afterAll(async () => { await db.close(); });
describe("suspension et anonymisation sécurisées", () => {
  it("suspend, révoque les sessions et refuse un ancien JWT à l'entrée de toute requête", async () => {
    await change("suspended");
    expect((await db.query("select * from auth.sessions where user_id=$1", [target])).rows).toHaveLength(0);
    expect((await db.query("select * from auth.refresh_tokens where user_id=$1", [target])).rows).toHaveLength(0);
    await signIn(target);
    await expect(db.query("select check_account_access()")).rejects.toThrow("suspendu");
    await expect(change("active", "suspended")).rejects.toThrow("réservé");
  });
  it("réactive sans modifier le mot de passe et conserve les déclarations", async () => {
    await db.query("insert into declarations values ($1,'pending','Adresse','[DON]',12,null)", [target]);
    await change("suspended");
    await change("active", "suspended");
    await signIn(target);
    await db.query("select check_account_access()");
    expect((await db.query("select encrypted_password,banned_until from auth.users where id=$1", [target])).rows[0]).toMatchObject({ encrypted_password: "hash", banned_until: null });
    expect((await db.query("select * from declarations")).rows).toHaveLength(1);
  });
  it("interdit la modification de son propre accès", async () => {
    await expect(db.query("select admin_set_account_status($1,'active','suspended','Décision')", [admin])).rejects.toThrow("autre administrateur");
  });
  it("refuse les décisions d'un ménage ou d'un visiteur", async () => {
    for (const id of [target, ""]) { await signIn(id); await expect(change("suspended")).rejects.toThrow("réservé"); }
  });
  it("exige un motif de 3 à 300 caractères et un état attendu à jour", async () => {
    for (const reason of ["ab", "x".repeat(301)]) await expect(change("suspended", "active", reason)).rejects.toThrow("3 à 300");
    await expect(change("suspended", "suspended")).rejects.toThrow("Actualisez");
    await change("suspended", "active", "abc");
    await change("active", "suspended", "x".repeat(300));
    expect((await db.query("select * from account_status_events")).rows).toHaveLength(2);
  });
  it("refuse l'anonymisation avec une déclaration active", async () => {
    for (const status of ["pending", "scheduled"]) {
      await db.exec("truncate declarations");
      await db.query("insert into declarations(user_id,status) values ($1,$2)", [target,status]);
      await expect(change("anonymized")).rejects.toThrow("Clôturez");
    }
  });
  it("refuse l'anonymisation avec une tournée planifiée", async () => {
    await db.query("insert into tours values ($1,'planned','Repère privé')", [target]);
    await expect(change("anonymized")).rejects.toThrow("Clôturez");
  });
  it("retire les coordonnées, conserve les poids/prix et le choix don, interdit tout retour", async () => {
    await db.query("insert into declarations values ($1,'collected','Adresse','[DON] Texte privé',12,0),($1,'collected','Adresse','Texte privé',20,50)", [target]);
    await change("anonymized");
    expect((await db.query("select address,note,collected_kg,price_per_kg from declarations order by collected_kg")).rows).toEqual([
      { address: "", note: "[DON]", collected_kg: "12", price_per_kg: "0" },
      { address: "", note: "", collected_kg: "20", price_per_kg: "50" },
    ]);
    expect((await db.query("select full_name,address from profiles where id=$1", [target])).rows[0]).toEqual({full_name:"Compte anonymisé",address:""});
    expect((await db.query("select encrypted_password,raw_user_meta_data from auth.users where id=$1", [target])).rows[0]).toEqual({ encrypted_password:null,raw_user_meta_data:{} });
    expect((await db.query("select * from auth.identities where user_id=$1", [target])).rows).toHaveLength(0);
    await expect(change("active", "anonymized")).rejects.toThrow("ne peut pas");
  });
  it("protège le dernier administrateur actif même avec un admin suspendu restant", async () => {
    await db.query("insert into user_roles values ($1,'admin')", [target]);
    await change("suspended");
    await expect(db.query("delete from user_roles where user_id=$1 and role='admin'", [admin])).rejects.toThrow("dernier administrateur actif");
  });
  it("masque l'audit aux ménages et refuse les écritures directes", async () => {
    await change("suspended");
    await signIn(other);
    await db.exec("set role authenticated");
    try {
      expect((await db.query("select * from account_status_events")).rows).toHaveLength(0);
      await expect(db.query("update account_states set status='active'")).rejects.toThrow("permission denied");
    } finally { await db.exec("reset role"); }
  });
  it("installe le contrôle global de requêtes", async () => {
    expect((await db.query<{ rolconfig: string[] }>("select rolconfig from pg_roles where rolname='authenticator'")).rows[0]?.rolconfig).toContain("pgrst.db_pre_request=public.check_account_access");
  });
});