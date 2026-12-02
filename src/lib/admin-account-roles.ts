import { supabase } from "@/integrations/supabase/client";
import type { Role } from "@/lib/auth";

export const accountRoleOptions: { value: Role; label: string }[] = [
  { value: "household", label: "Ménage" },
  { value: "company", label: "Entreprise / collecteur" },
  { value: "admin", label: "Administrateur" },
];

export function parseAccountRoles(value: string): Role[] {
  return value.split(",").filter((role): role is Role =>
    role === "household" || role === "company" || role === "admin",
  ).sort();
}

export function accountRoleLabel(roles: string[]) {
  return roles.map((role) => accountRoleOptions.find((item) => item.value === role)?.label ?? role).join(" · ") || "Aucun rôle";
}

export type AccountRoleEvent = {
  id: string;
  previous_roles: string[];
  next_roles: string[];
  reason: string;
  created_at: string;
  actor_name: string;
};

async function roleRpc<T>(name: string, args: Record<string, unknown>): Promise<T> {
  if (!navigator.onLine) throw new Error("Une connexion est nécessaire pour gérer les rôles.");
  const call = supabase.rpc as unknown as (name: string, args: Record<string, unknown>) => Promise<{ data: T; error: { message: string; code?: string } | null }>;
  const { data, error } = await call.call(supabase, name, args);
  if (error) {
    if (error.code === "PGRST202" || error.code === "42883") {
      throw new Error("Gestion des rôles non activée : exécutez le script SQL admin-account-roles sur votre base externe.");
    }
    throw new Error(error.message);
  }
  return data;
}

export const getAccountRoleHistory = (id: string) =>
  roleRpc<AccountRoleEvent[]>("admin_account_role_history", { _id: id });

export const setAccountRole = (id: string, role: Role, previousRoles: Role[], reason: string) =>
  roleRpc<null>("admin_set_account_role", {
    _id: id, _role: role, _expected_roles: previousRoles, _reason: reason.trim(),
  });