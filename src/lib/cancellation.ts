export const CANCELLATION_REASONS = [
  { id: "entry_error", label: "Erreur de matière ou de quantité" },
  { id: "another_collector", label: "Déjà remis à un autre collecteur" },
  { id: "waiting_too_long", label: "Attente trop longue" },
  { id: "unavailable", label: "Matières indisponibles" },
  { id: "other", label: "Autre motif" },
] as const;
export const INCIDENT_REASONS = [
  { id: "absent", label: "Ménage absent / concession fermée" },
  { id: "non_conforming", label: "Matière non conforme" },
  { id: "refused", label: "Remise des matières refusée" },
  { id: "other", label: "Autre motif" },
] as const;
export function validReason(code: string, detail: string, incident = false) {
  const options = incident ? INCIDENT_REASONS : CANCELLATION_REASONS;
  return options.some((r) => r.id === code) && detail.trim().length <= 300 && (code !== "other" || detail.trim().length > 0);
}
// Tours currently have a date, not an appointment time: midnight in Togo (UTC) is the conservative boundary.
export function cancellationAllowed(status: string, tourDate: string | null, now = Date.now()) {
  if (status === "pending") return true;
  if (status !== "scheduled" || !tourDate) return false;
  return new Date(`${tourDate.slice(0, 10)}T00:00:00Z`).getTime() - now > 24 * 60 * 60 * 1000;
}
export function reasonLabel(code: string | null) {
  return [...CANCELLATION_REASONS, ...INCIDENT_REASONS].find((r) => r.id === code)?.label ?? code ?? "Motif non renseigné";
}
export function cancellationRate(cancelled: number, total: number) {
  return total > 0 ? Math.round(cancelled / total * 1000) / 10 : 0;
}