import { describe, expect, it, vi } from "vitest";
vi.mock("@/integrations/supabase/client", () => ({ supabase: { rpc: vi.fn() } }));
import { coordinationLink, delayLevel, EMPTY_FILTERS, filterPending, groupPending, matchingTours, type PendingDeclaration } from "@/lib/admin-pending";
const now = Date.parse("2026-12-03T09:44:00Z");
const row = (id: string, hours: number, donation = false, quartier = "Tomdè"): PendingDeclaration => ({ id, material_id: "pet", estimated_kg: 12, created_at: new Date(now - hours * 3600000).toISOString(), donation, quartier });
describe("suivi des gisements", () => {
  it("déclenche l'alerte exactement à 48 h", () => {
    expect(delayLevel(new Date(now - 48 * 3600000 + 1).toISOString(), now)).toBe("recent");
    expect(delayLevel(new Date(now - 48 * 3600000).toISOString(), now)).toBe("late");
  });
  it("déclenche la priorité exactement à 7 jours", () => {
    expect(delayLevel(new Date(now - 7 * 86400000 + 1).toISOString(), now)).toBe("late");
    expect(delayLevel(new Date(now - 7 * 86400000).toISOString(), now)).toBe("priority");
  });
  it("classe les plus anciennes d'abord sans modifier les données", () => {
    const rows = [row("new", 2), row("old", 200)];
    expect(filterPending(rows, EMPTY_FILTERS, now).map((r) => r.id)).toEqual(["old", "new"]);
    expect(rows.map((r) => r.id)).toEqual(["new", "old"]);
  });
  it("conserve les quartiers inconnus et sépare ventes et dons dans les totaux", () => {
    expect(groupPending([row("a", 1, false, " "), row("b", 2, true, "")])).toEqual([{ quartier: "Non renseigné", count: 2, kg: 24, sales: 1, donations: 1, materials: ["pet"] }]);
  });
  it("combine les quatre filtres sans mélanger les intentions", () => {
    const rows = [row("don", 60, true), row("vente", 60), row("recent", 1, true), row("autre", 60, true, "Kélégou")];
    expect(filterPending(rows, { quartier: "Tomdè", material: "pet", intent: "donation", delay: "late" }, now).map((r) => r.id)).toEqual(["don"]);
  });
  it("associe uniquement les tournées à venir du même quartier", () => {
    const tours = [{ id: "today", company_id: "c", zone: " tomdè ", tour_date: "2026-12-03" }, { id: "past", company_id: "c", zone: "Tomdè", tour_date: "2026-12-02" }, { id: "other", company_id: "c", zone: "Kélégou", tour_date: "2026-12-04" }];
    expect(matchingTours(tours, "Tomdè", now).map((t) => t.id)).toEqual(["today"]);
    expect(matchingTours(tours, "", now)).toEqual([]);
  });
  it("n'envoie aucune identité ni adresse de ménage dans la relance", () => {
    const privateRow = { ...row("a", 60), full_name: "Identité privée", phone: "22899999999", address: "Maison privée", note: "Information privée" };
    const link = coordinationLink("90000001", [privateRow]);
    expect(link).toContain("https://wa.me/22890000001?");
    const message = decodeURIComponent(link ?? "");
    expect(message).toContain("Tomdè"); expect(message).toContain("12 kg");
    for (const value of [privateRow.full_name, privateRow.phone, privateRow.address, privateRow.note]) expect(message).not.toContain(value);
    expect(coordinationLink("invalid", [privateRow])).toBeNull();
    expect(coordinationLink("90000001", [])).toBeNull();
  });
});