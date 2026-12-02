// @vitest-environment node
import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

const db = new PGlite();
const admin = "11111111-1111-4111-8111-111111111111";
const target = "22222222-2222-4222-8222-222222222222";
async function signIn(id: string) { await db.query("select set_config('test.uid',$1,false)", [id]); }
async function change(role: string, previous = ["household"], reason = "Validation du compte") {
  return db.query("select admin_set_account_role($1,$2,$3,$4)", [target, role, previous, reason]);
}
async function roles() {
  return (await db.query<{ role: string }>("select role::text from user_roles where user_id=$1 order by role::text", [target])).rows.map((row) => row.role);
}
beforeAll(async () => {
  await db.exec(`
    create role anon; create role authenticated; create role service_role;
    create schema auth;
    create table auth.users(id uuid primary key);
    create function auth.uid() returns uuid language sql as $$select nullif(current_setting('test.uid',true),'')::uuid$$;
    create type app_role as enum ('household','company','admin');
    create table profiles(id uuid primary key,full_name text,city text);
    create table user_roles(user_id uuid,role app_role,unique(user_id,role));
    create table companies(id uuid primary key,name text not null,city text not null);
    create table declarations(user_id uuid,status text);
    create table tours(company_id uuid,status text);
    create function has_role(_id uuid,_role app_role) returns boolean language sql security definer set search_path=public as $$select exists(select 1 from user_roles where user_id=_id and role=_role)$$;
    grant usage on schema public,auth to authenticated,anon;
    grant select,insert,update,delete on user_roles to authenticated;
    insert into auth.users values ('${admin}'),('${target}');
    insert into profiles values ('${admin}','Admin','Kara'),('${target}','Collecteur test','Kara');
  `);
  const sql = readFileSync(new URL("../../db/admin-account-roles.sql", import.meta.url), "utf8");
  await db.exec(sql);
  await db.exec(sql);
}, 30000);
beforeEach(async () => {
  await db.exec("reset role; truncate account_role_events,user_roles,companies,declarations,tours");
  await db.query("insert into user_roles values ($1,'admin'),($2,'household')", [admin, target]);
  await signIn(admin);
});
afterAll(async () => { await db.close(); });

describe("gestion sécurisée des rôles", () => {
  it("ajoute admin tout en conservant le rôle ménage et en auditant l'auteur", async () => {
    await change("admin");
    expect(await roles()).toEqual(["admin", "household"]);
    const events = await db.query<{ actor_id: string; previous_roles: string[]; next_roles: string[]; reason: string }>("select * from account_role_events");
    expect(events.rows[0]).toMatchObject({ actor_id: admin, previous_roles: ["household"], next_roles: ["admin", "household"], reason: "Validation du compte" });
  });
  it("interdit l'élévation par un ménage et par un visiteur", async () => {
    for (const id of [target, ""]) {
      await signIn(id);
      await expect(change("admin")).rejects.toThrow("réservé");
    }
    expect(await roles()).toEqual(["household"]);
  });
  it("interdit la modification de son propre rôle", async () => {
    await expect(db.query("select admin_set_account_role($1,'household',array['admin'],'Changement')", [admin])).rejects.toThrow("autre administrateur");
  });
  it("refuse les rôles invalides et les motifs absents ou trop longs", async () => {
    await expect(change("superadmin")).rejects.toThrow("invalide");
    for (const reason of ["", "ab", "a".repeat(301)]) await expect(change("admin", ["household"], reason)).rejects.toThrow("3 à 300");
    expect(await roles()).toEqual(["household"]);
  });
  it("refuse une modification fondée sur des rôles périmés", async () => {
    await change("admin");
    await expect(change("company")).rejects.toThrow("ont changé");
    expect(await roles()).toEqual(["admin", "household"]);
  });
  it("crée la fiche entreprise sans supprimer les anciennes déclarations", async () => {
    await db.query("insert into declarations values ($1,'collected')", [target]);
    await change("company");
    expect(await roles()).toEqual(["company"]);
    expect((await db.query("select * from companies")).rows).toHaveLength(1);
    expect((await db.query("select * from declarations")).rows).toHaveLength(1);
  });
  it("refuse la conversion en entreprise avec une déclaration active", async () => {
    for (const status of ["pending", "scheduled"]) {
      await db.exec("truncate declarations");
      await db.query("insert into declarations values ($1,$2)", [target, status]);
      await expect(change("company")).rejects.toThrow("déclarations actives");
    }
  });
  it("refuse la conversion en ménage avec une tournée planifiée", async () => {
    await change("company");
    await db.query("insert into tours values ($1,'planned')", [target]);
    await expect(change("household", ["company"])).rejects.toThrow("tournées actives");
    expect(await roles()).toEqual(["company"]);
  });
  it("retire le privilège admin sans détruire le compte", async () => {
    await change("admin");
    await change("household", ["admin", "household"]);
    expect(await roles()).toEqual(["household"]);
    expect((await db.query("select * from profiles where id=$1", [target])).rows).toHaveLength(1);
  });
  it("préserve le dernier admin indépendamment du contrôle d'accès", async () => {
    // Simule un contrôle d'accès valide ; la protection du dernier admin reste indépendante.
    await db.exec("create or replace function has_role(_id uuid,_role app_role) returns boolean language sql as $$select true$$");
    try {
      await db.exec("delete from user_roles");
      await db.query("insert into user_roles values ($1,'admin')", [target]);
      await expect(change("household", ["admin"])).rejects.toThrow("dernier administrateur");
      expect(await roles()).toEqual(["admin"]);
    } finally {
      await db.exec("create or replace function has_role(_id uuid,_role app_role) returns boolean language sql security definer set search_path=public as $$select exists(select 1 from user_roles where user_id=_id and role=_role)$$");
    }
  });
  it("empêche l'écriture directe de rôles et masque l'audit aux ménages", async () => {
    await change("admin");
    await signIn("");
    await db.exec("set role anon");
    try { await expect(change("admin")).rejects.toThrow("permission denied"); }
    finally { await db.exec("reset role"); }
    await db.query("delete from user_roles where user_id=$1 and role='admin'", [target]);
    await signIn(target);
    await db.exec("set role authenticated");
    try {
      await expect(db.query("insert into user_roles values ($1,'admin')", [target])).rejects.toThrow("permission denied");
      expect((await db.query("select * from account_role_events")).rows).toEqual([]);
      await expect(db.query("select admin_account_role_history($1)", [target])).rejects.toThrow("réservé");
    } finally { await db.exec("reset role"); }
  });
});