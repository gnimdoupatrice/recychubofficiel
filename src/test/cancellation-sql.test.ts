// @vitest-environment node
import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { beforeAll, afterAll, describe, expect, it } from "vitest";

const household = "11111111-1111-4111-8111-111111111111";
const company = "22222222-2222-4222-8222-222222222222";
const stranger = "33333333-3333-4333-8333-333333333333";
const admin = "44444444-4444-4444-8444-444444444444";
const db = new PGlite();
async function signIn(id: string) { await db.query("select set_config('test.uid',$1,false)", [id]); }
async function declaration(status = "pending", days = 3) {
  const tour = await db.query<{ id: string }>("insert into tours(company_id,tour_date,status) values ($1,current_date+$2::integer,'planned') returning id", [company, days]);
  const tourId = tour.rows[0]?.id;
  if (!tourId) throw new Error("Missing test tour");
  const result = await db.query<{ id: string }>("insert into declarations(user_id,status,tour_id,material_id,quartier,estimated_kg) values ($1,$2,$3,'plastique','Tomdè',20) returning id", [household, status, status === "scheduled" ? tourId : null]);
  const id = result.rows[0]?.id;
  if (!id) throw new Error("Missing test declaration");
  return { id, tourId };
}
beforeAll(async () => {
  await db.exec(`
    create role anon; create role authenticated; create role service_role;
    create schema auth;
    create function auth.uid() returns uuid language sql as $$select nullif(current_setting('test.uid',true),'')::uuid$$;
    create table profiles(id uuid primary key,phone text);
    create table companies(id uuid primary key,name text);
    create table user_roles(user_id uuid,role text);
    create table tours(id uuid primary key default gen_random_uuid(),company_id uuid,tour_date date,status text);
    create table declarations(id uuid primary key default gen_random_uuid(),user_id uuid,status text,tour_id uuid references tours(id),material_id text,quartier text,estimated_kg numeric,collected_kg numeric,price_per_kg numeric);
    create function public.has_role(_user_id uuid,_role text) returns boolean language sql security definer as $$select exists(select 1 from user_roles where user_id=_user_id and role=_role)$$;
    create function public.owns_tour(_tour uuid,_user uuid) returns boolean language sql security definer as $$select exists(select 1 from tours where id=_tour and company_id=_user)$$;
    create function public.admin_guard() returns void language plpgsql as $$begin if not public.has_role(auth.uid(),'admin') then raise exception 'Accès réservé'; end if; end$$;
    insert into user_roles values ('${admin}','admin');
    insert into companies values ('${company}','Collecteur test');
    insert into profiles values ('${company}','22890000000');
    grant usage on schema public,auth to authenticated;
    grant execute on function auth.uid() to authenticated;
  `);
  const sql = readFileSync(new URL("../../db/cancellation-safety.sql", import.meta.url), "utf8");
  await db.exec(sql);
  await db.exec(sql); // Activation must be safely repeatable.
}, 30000);
afterAll(async () => { await db.close(); });

describe("sécurité SQL des annulations", () => {
  it("enregistre le motif, l'auteur et la date d'une annulation en attente", async () => {
    const { id } = await declaration(); await signIn(household);
    await db.query("select cancel_declaration($1,'waiting_too_long','')", [id]);
    const result = await db.query<{ status: string; cancellation_reason: string; cancelled_by: string; cancelled_at: Date | null }>("select * from declarations where id=$1", [id]);
    expect(result.rows[0]?.status).toBe("cancelled");
    expect(result.rows[0]?.cancellation_reason).toBe("waiting_too_long");
    expect(result.rows[0]?.cancelled_by).toBe("household");
    expect(result.rows[0]?.cancelled_at).not.toBeNull();
  });
  it("refuse autre motif vide", async () => {
    const { id } = await declaration(); await signIn(household);
    await expect(db.query("select cancel_declaration($1,'other','  ')", [id])).rejects.toThrow("motif valide");
  });
  it("refuse l'annulation d'un autre ménage", async () => {
    const { id } = await declaration(); await signIn(stranger);
    await expect(db.query("select cancel_declaration($1,'entry_error','')", [id])).rejects.toThrow("inaccessible");
  });
  it("refuse le jour même et la veille à moins de 24h", async () => {
    for (const days of [0, 1]) {
      const { id } = await declaration("scheduled", days); await signIn(household);
      await expect(db.query("select cancel_declaration($1,'entry_error','')", [id])).rejects.toThrow("24 h");
    }
  });
  it("conserve un incident sans maintenir l'association donnant accès à l'adresse", async () => {
    const { id, tourId } = await declaration("scheduled", 3); await signIn(household);
    await db.query("select cancel_declaration($1,'other','  Déplacement imprévu  ')", [id]);
    const row = await db.query<{ tour_id: string | null; cancellation_detail: string }>("select * from declarations where id=$1", [id]);
    expect(row.rows[0]?.tour_id).toBeNull();
    expect(row.rows[0]?.cancellation_detail).toBe("Déplacement imprévu");
    await signIn(company);
    const events = await db.query<{ kind: string; reason: string }>("select * from tour_incident_history($1)", [tourId]);
    expect(events.rows.map((e) => [e.kind, e.reason])).toEqual([["cancelled", "other"]]);
  });
  it("refuse l'ancien appel sans motif", async () => {
    const { id } = await declaration(); await signIn(household);
    await expect(db.query("select cancel_declaration($1)", [id])).rejects.toThrow("motif est obligatoire");
  });
  it("refuse une déclaration déjà collectée", async () => {
    const { id } = await declaration("collected"); await signIn(household);
    await expect(db.query("select cancel_declaration($1,'entry_error','')", [id])).rejects.toThrow("clôturée");
  });
  it("enregistre un ménage absent sans inventer de poids ni de paiement", async () => {
    const { id, tourId } = await declaration("scheduled", 0); await signIn(company);
    await db.query("select report_stop_incident($1,'absent','')", [id]);
    const row = await db.query<{ collected_kg: number | null; price_per_kg: number | null; cancelled_by: string }>("select * from declarations where id=$1", [id]);
    expect(row.rows[0]?.collected_kg).toBeNull();
    expect(row.rows[0]?.price_per_kg).toBeNull();
    expect(row.rows[0]?.cancelled_by).toBe("company");
    const event = await db.query<{ kind: string }>("select * from tour_incident_history($1)", [tourId]);
    expect(event.rows[0]?.kind).toBe("not_collected");
  });
  it("interdit les incidents futurs et ceux d'un autre collecteur", async () => {
    const { id } = await declaration("scheduled", 3); await signIn(company);
    await expect(db.query("select report_stop_incident($1,'absent','')", [id])).rejects.toThrow("jour du passage");
    await signIn(stranger);
    await expect(db.query("select report_stop_incident($1,'absent','')", [id])).rejects.toThrow("non modifiable");
  });
  it("réserve le rapport à l'administrateur et lui permet d'annuler le jour même", async () => {
    const { id } = await declaration("scheduled", 0); await signIn(household);
    await expect(db.query("select admin_cancellation_report()")).rejects.toThrow("réservé");
    await expect(db.query("select admin_cancel_declaration($1,'other','Urgence')", [id])).rejects.toThrow("réservé");
    await signIn(admin);
    await db.query("select admin_cancel_declaration($1,'other','Urgence')", [id]);
    const report = await db.query<{ admin_cancellation_report: { not_collected: number; details: { cancelled_by: string }[] } }>("select admin_cancellation_report()");
    expect(report.rows[0]?.admin_cancellation_report.not_collected).toBe(1);
    expect(report.rows[0]?.admin_cancellation_report.details.some((d) => d.cancelled_by === "admin")).toBe(true);
  });
  it("ne retourne le téléphone qu'au ménage propriétaire d'une déclaration programmée", async () => {
    const { id } = await declaration("scheduled", 3); await signIn(stranger);
    const hidden = await db.query<{ contact: unknown }>("select household_collector_contact($1) as contact", [id]);
    expect(hidden.rows[0]?.contact).toBeNull();
    await signIn(household);
    const visible = await db.query<{ contact: { name: string } }>("select household_collector_contact($1) as contact", [id]);
    expect(visible.rows[0]?.contact.name).toBe("Collecteur test");
  });
  it("applique les restrictions de lecture de l'historique à un autre collecteur", async () => {
    await signIn(stranger); await db.exec("set role authenticated");
    try {
      const rows = await db.query("select * from tour_incidents");
      expect(rows.rows).toEqual([]);
    } finally { await db.exec("reset role"); }
  });
});