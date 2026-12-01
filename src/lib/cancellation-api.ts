import { supabase } from "@/integrations/supabase/client";

export type CancellationDetail = { id: string; cancellation_reason: string | null; cancellation_detail: string | null; cancelled_at: string | null; cancelled_by: string | null };
export type CancellationReport = {
  total: number; cancelled: number; not_collected: number;
  reasons: { reason: string | null; quartier: string; count: number }[];
  details: CancellationDetail[];
};
export type TourIncident = { id: string; declaration_id: string; material_id: string; quartier: string; estimated_kg: number; kind: string; reason: string; actor: string; created_at: string };
type ReasonArgs = { _id: string; _reason: string; _detail: string };
type Api = {
  cancel_declaration: { args: ReasonArgs; result: null };
  admin_cancel_declaration: { args: ReasonArgs; result: null };
  report_stop_incident: { args: ReasonArgs; result: null };
  household_collector_contact: { args: { _id: string }; result: { name: string; phone: string } | null };
  tour_incident_history: { args: { _tour: string }; result: TourIncident[] };
  admin_cancellation_report: { args: Record<string, never>; result: CancellationReport };
};
// External schema is activated manually; keep pending RPC types here rather than modifying generated types.
export async function cancellationRpc<K extends keyof Api>(name: K, args: Api[K]["args"]): Promise<Api[K]["result"]> {
  const call = supabase.rpc as unknown as (name: string, args: unknown) => Promise<{ data: Api[K]["result"]; error: { message: string; code?: string } | null }>;
  const { data, error } = await call.call(supabase, name, args);
  if (error) {
    if (error.code === "PGRST202" || error.code === "42P01") throw new Error("Cette fonction attend l’activation du script d’annulation sur votre projet.");
    throw new Error(error.message);
  }
  return data;
}