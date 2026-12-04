import { supabase } from "@/integrations/supabase/client";

export type AccountStatus = "active" | "suspended" | "anonymized";
export type AccountStatusRow = { id: string; status: AccountStatus; updated_at: string | null };
export type AccountStatusEvent = { id: string; previous_status: AccountStatus; next_status: AccountStatus; reason: string; created_at: string };
export const statusLabels: Record<AccountStatus, string> = { active: "Actif", suspended: "Suspendu", anonymized: "Anonymisé" };

export function validateStatusChange(selfId: string | undefined, targetId: string, current: AccountStatus, next: AccountStatus, reason: string) {
  if (selfId === targetId) return "Un autre administrateur doit gérer votre compte.";
  if (current === "anonymized") return "Un compte anonymisé ne peut pas être réactivé.";
  if (current === next) return "Choisissez un autre état.";
  if (reason.trim().length < 3 || reason.trim().length > 300) return "Indiquez un motif de 3 à 300 caractères.";
  return null;
}

async function statusRpc<T>(name: string, args: Record<string, unknown>): Promise<T> {
  if (!navigator.onLine) throw new Error("Une connexion est nécessaire pour gérer les comptes.");
  const call = supabase.rpc as unknown as (name: string, args: Record<string, unknown>) => Promise<{ data: T; error: { message: string; code?: string } | null }>;
  const { data, error } = await call.call(supabase, name, args);
  if (error) {
    if (error.code === "PGRST202" || error.code === "42883") throw new Error("Gestion des comptes non activée : exécutez le SQL admin-account-status sur votre base externe.");
    throw new Error(error.message);
  }
  return data;
}
export const getAccountStatuses = (ids: string[]) => statusRpc<AccountStatusRow[]>("admin_account_statuses", { _ids: ids });
export const getAccountStatusHistory = (id: string) => statusRpc<AccountStatusEvent[]>("admin_account_status_history", { _id: id });
export const setAccountStatus = (id: string, expected: AccountStatus, next: AccountStatus, reason: string) => statusRpc<null>("admin_set_account_status", { _id: id, _expected: expected, _next: next, _reason: reason.trim() });