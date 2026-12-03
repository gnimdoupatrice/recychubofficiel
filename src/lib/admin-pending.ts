import { supabase } from "@/integrations/supabase/client";
import type { Intent } from "@/lib/declaration-form";

export type PendingDeclaration = {
  id: string; material_id: string; estimated_kg: number; quartier: string;
  created_at: string; donation: boolean;
};
export type PendingCollector = { id: string; name: string; phone: string };
export type PendingTour = { id: string; company_id: string; tour_date: string; zone: string };
export type PendingOverview = {
  declarations: PendingDeclaration[]; collectors: PendingCollector[];
  tours: PendingTour[]; generated_at: string;
};
export type Delay = "recent" | "late" | "priority" | "unknown";
export type PendingFilters = { quartier: string; material: string; intent: "all" | Intent; delay: "all" | Delay };
export const EMPTY_FILTERS: PendingFilters = { quartier: "all", material: "all", intent: "all", delay: "all" };

export function delayLevel(createdAt: string, now: number): Delay {
  const time = Date.parse(createdAt);
  if (!Number.isFinite(time)) return "unknown";
  const age = Math.max(0, now - time);
  if (age >= 7 * 24 * 60 * 60 * 1000) return "priority";
  if (age >= 48 * 60 * 60 * 1000) return "late";
  return "recent";
}
export function quartierLabel(value: string) { return value.trim() || "Non renseigné"; }
export function filterPending(rows: PendingDeclaration[], filters: PendingFilters, now: number) {
  return rows.filter((row) =>
    (filters.quartier === "all" || quartierLabel(row.quartier) === filters.quartier) &&
    (filters.material === "all" || row.material_id === filters.material) &&
    (filters.intent === "all" || row.donation === (filters.intent === "donation")) &&
    (filters.delay === "all" || delayLevel(row.created_at, now) === filters.delay)
  ).sort((a, b) => (Date.parse(a.created_at) || 0) - (Date.parse(b.created_at) || 0) || a.id.localeCompare(b.id));
}
export function groupPending(rows: PendingDeclaration[]) {
  const groups = new Map<string, { quartier: string; count: number; kg: number; donations: number; sales: number; materials: string[] }>();
  for (const row of rows) {
    const quartier = quartierLabel(row.quartier);
    const group = groups.get(quartier) ?? { quartier, count: 0, kg: 0, donations: 0, sales: 0, materials: [] };
    group.count++;
    group.kg += Number(row.estimated_kg);
    if (row.donation) group.donations++; else group.sales++;
    if (!group.materials.includes(row.material_id)) group.materials.push(row.material_id);
    groups.set(quartier, group);
  }
  return [...groups.values()].sort((a, b) => b.count - a.count || a.quartier.localeCompare(b.quartier, "fr"));
}
export function matchingTours(tours: PendingTour[], quartier: string, now: number) {
  const zone = quartier.trim().toLocaleLowerCase("fr");
  if (!zone) return [];
  const today = new Date(now).toISOString().slice(0, 10);
  return tours.filter((tour) => tour.zone.trim().toLocaleLowerCase("fr") === zone && tour.tour_date >= today)
    .sort((a, b) => a.tour_date.localeCompare(b.tour_date));
}
/** Only the allowlisted summary goes to WhatsApp, never household identity or notes. */
export function coordinationLink(phone: string, rows: PendingDeclaration[]) {
  let digits = phone.replace(/\D/g, "");
  if (digits.length === 8) digits = `228${digits}`;
  if (!/^228\d{8}$/.test(digits) || rows.length === 0) return null;
  const lines = groupPending(rows).map((group) => `${group.quartier} : ${group.materials.join(", ")} · environ ${group.kg} kg (${group.sales} vente(s), ${group.donations} don(s)).`);
  return `https://wa.me/${digits}?text=${encodeURIComponent(`Bonjour, des matières sont en attente sur RecycHub.\n${lines.join("\n")}\nPouvez-vous consulter les déclarations disponibles et accepter celles que vous pouvez collecter ?`)}`;
}
export async function getPendingOverview(): Promise<PendingOverview> {
  const call = supabase.rpc as unknown as (name: string) => Promise<{ data: PendingOverview | null; error: { message: string; code?: string } | null }>;
  const { data, error } = await call.call(supabase, "admin_pending_overview");
  if (error) {
    if (error.code === "PGRST202" || /could not find.*function/i.test(error.message)) {
      throw new Error("Le suivi n’est pas encore activé sur votre base externe. Exécutez le script db/admin-pending-overview.sql, puis actualisez.");
    }
    throw new Error(error.message);
  }
  if (!data) throw new Error("Le suivi n’a retourné aucune réponse. Réessayez.");
  return data;
}