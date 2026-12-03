// @vitest-environment node
import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { beforeAll, afterAll, describe, expect, it } from "vitest";
import type { PendingOverview } from "@/lib/admin-pending";
const db = new PGlite();
const admin = "11111111-1111-4111-8111-111111111111";
const collector = "22222222-2222-4222-8222-222222222222";
const household = "33333333-3333-4333-8333-333333333333";
beforeAll(async () => {
  await db.exec(`create role anon; create role authenticated; create role service_role; create schema auth;
    create table auth.users(id uuid primary key, raw_user_meta_data jsonb);
    create function auth.uid() returns uuid language sql as $$select nullif(current_setting('test.uid',true),'')::uuid$$;
    grant usage on schema public,auth to authenticated,anon;`);
  await db.exec(readFileSync(new URL("../../drizzle/migrations/0000_recyclage_schema.sql", import.meta.url), "utf8"));
  await db.query("insert into auth.users values ($1,'{}'),($2,'{\"role\":\"company\",\"full_name\":\"Collecteur test\",\"phone\":\"22890000001\"}'),($3,'{}')", [admin, collector, household]);
  await db.query("insert into user_roles(user_id,role) values ($1,'admin')", [admin]);
  await db.query("insert into declarations(user_id,material_id,estimated_kg,quartier,note,status,address) values ($1,'pet',12,'Tomdè','[DON] Note privée','pending','Adresse privée'),($1,'pet',20,'Tomdè','','scheduled',''),($1,'pet',30,'Tomdè','','collected',''),($1,'pet',40,'Tomdè','','cancelled','')", [household]);
  await db.query("insert into tours(company_id,tour_date,status,zone) values ($1,current_date,'planned','Tomdè'),($1,current_date-1,'planned','Tomdè'),($1,current_date+1,'done','Tomdè')", [collector]);
  const sql = readFileSync(new URL("../../db/admin-pending-overview.sql", import.meta.url), "utf8");
  await db.exec(sql); await db.exec(sql);
}, 30000);
afterAll(async () => { await db.close(); });
async function signIn(id: string) { await db.query("select set_config('test.uid',$1,false)", [id]); }
async function overview() { return (await db.query<{ data: PendingOverview }>("select admin_pending_overview() as data")).rows[0]?.data; }
describe("lecture sécurisée des gisements", () => {
  it("exclut les déclarations déjà acceptées, collectées et annulées", async () => {
    await signIn(admin); const data = await overview();
    expect(data?.declarations).toHaveLength(1); expect(data?.declarations[0]?.estimated_kg).toBe(12);
    expect(data?.declarations[0]?.donation).toBe(true);
  });
  it("omet les identités, adresses et notes des ménages", async () => {
    await signIn(admin); const data = await overview();
    expect(Object.keys(data?.declarations[0] ?? {}).sort()).toEqual(["created_at", "donation", "estimated_kg", "id", "material_id", "quartier"]);
    expect(JSON.stringify(data)).not.toContain("Adresse privée"); expect(JSON.stringify(data)).not.toContain("Note privée");
  });
  it("ne propose que les tournées planifiées à venir et des collecteurs métier", async () => {
    await signIn(admin); const data = await overview();
    expect(data?.tours).toHaveLength(1); expect(data?.collectors.map((c) => c.id)).toEqual([collector]);
    expect(data?.collectors[0]?.phone).toBe("22890000001");
  });
  it("refuse les ménages, collecteurs et visiteurs", async () => {
    for (const id of [household, collector, ""]) { await signIn(id); await expect(overview()).rejects.toThrow("réservé"); }
    await db.exec("set role anon");
    try { await expect(overview()).rejects.toThrow("permission denied"); } finally { await db.exec("reset role"); }
  });
  it("accorde la lecture RPC à l'administrateur authentifié sans modifier les opérations", async () => {
    await signIn(admin); await db.exec("set role authenticated");
    try { expect((await overview())?.declarations).toHaveLength(1); } finally { await db.exec("reset role"); }
    expect((await db.query("select * from declarations where status='scheduled'")).rows).toHaveLength(1);
  });
});