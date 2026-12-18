import { DeclarationPhoto } from "@/components/DeclarationPhoto";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { isDonation, payout, stripIntent } from "@/lib/declaration-form";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { toast } from "sonner";
import { ArrowLeft, MapPin, Check } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { formatDate, formatFcfa } from "@/lib/auth";
import { AppShell, StatusBadge } from "@/components/AppShell";
import { Input } from "@/components/ui/input";
import { enqueue, isNetworkError, useOutbox, type OutboxItem } from "@/lib/offline";
import { Button } from "@/components/ui/button";
import { ReasonDialog } from "@/components/ReasonDialog";
import { cancellationRpc } from "@/lib/cancellation-api";
import { reasonLabel } from "@/lib/cancellation";
import { correctWeight, validCorrection, validWeighing } from "@/lib/weighing";

export const Route = createFileRoute("/_authenticated/tournees/$tourId")({
  head: () => ({
    meta: [
      { title: "Détail de la tournée — RecycHub Togo" },
      { name: "description", content: "Arrêts, adresses et pesées de votre tournée de collecte." },
      { property: "og:title", content: "Détail de la tournée — RecycHub Togo" },
      { property: "og:description", content: "Gérez les arrêts de votre tournée." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: TourDetail,
});

function TourDetail() {
  const { tourId } = Route.useParams();
  const qc = useQueryClient();
  const navigate = useNavigate();
  const outbox = useOutbox();
  const { data: mats = [] } = useQuery({
    queryKey: ["materials"],
    queryFn: async () => (await supabase.from("materials").select("*").order("sort")).data ?? [],
    staleTime: Infinity,
  });
  const { data: prices = [] } = useQuery({
    queryKey: ["my-prices-tour"],
    queryFn: async () => {
      const { data: u } = await supabase.auth.getUser();
      if (!u.user) throw new Error("Reconnectez-vous pour accéder à la tournée");
      return (await supabase.from("company_prices").select("*").eq("company_id", u.user.id)).data ?? [];
    },
  });
  const { data: tour, isLoading } = useQuery({
    queryKey: ["tour", tourId],
    queryFn: async () => {
      const { data, error } = await supabase.from("tours").select("*, declarations(*)").eq("id", tourId).maybeSingle();
      if (error) throw error;
      return data;
    },
  });
  const refresh = () => {
    qc.invalidateQueries({ queryKey: ["tour-incidents", tourId] });
    qc.invalidateQueries({ queryKey: ["tour", tourId] });
    qc.invalidateQueries({ queryKey: ["my-tours"] });
    qc.invalidateQueries({ queryKey: ["open-declarations"] });
    qc.invalidateQueries({ queryKey: ["my-declarations"] });
    qc.invalidateQueries({ queryKey: ["admin"] });
  };
  const pendingWeighings = outbox.some(item => (item.kind === "correct_weight" || item.kind === "complete_stop") && tour?.declarations.some(d => d.id === item.args._id));
  const setStatus = useMutation({
    mutationFn: async (status: "done" | "cancelled") => {
      if (pendingWeighings) throw new Error("Synchronisez les pesées en attente avant de clôturer la tournée.");
      const { error } = await supabase.from("tours").update({ status }).eq("id", tourId);
      if (error) throw error;
    },
    onError: (error: Error) => toast.error(error.message),
    onSuccess: (_, s) => { toast.success(s === "done" ? "Tournée terminée" : "Tournée annulée"); refresh(); navigate({ to: "/tableau-de-bord" }); },
  });
  const release = useMutation({
    mutationFn: async (id: string) => { const { error } = await supabase.rpc("release_from_tour", { _id: id }); if (error) throw error; },
    onSuccess: refresh,
  });
  const incidents = useQuery({ queryKey: ["tour-incidents", tourId], queryFn: () => cancellationRpc("tour_incident_history", { _tour: tourId }), refetchInterval: 30000 });

  if (isLoading) return <AppShell title="Tournée"><p className="text-muted-foreground">Chargement…</p></AppShell>;
  if (!tour) return <AppShell title="Tournée"><p className="text-muted-foreground">Tournée introuvable.</p></AppShell>;

  const stops = tour.declarations.filter((d) => d.status !== "cancelled" && d.status !== "pending")
    .sort((a, b) => a.quartier.localeCompare(b.quartier));
  const total = stops.reduce((s, d) => s + (d.status === "collected" ? payout(d.note, Number(d.collected_kg), Number(d.price_per_kg)) : 0), 0);
  const matName = (id: string) => mats.find((m) => m.id === id)?.name ?? id;
  const priceFor = (id: string) => prices.find((p) => p.material_id === id)?.price_per_kg;

  return (
    <AppShell title="Tournée">
      <Link to="/tableau-de-bord" className="inline-flex items-center gap-1 text-sm font-semibold text-primary"><ArrowLeft className="h-4 w-4" /> Retour</Link>
      <div className="mt-3 rounded-3xl bg-primary p-5 text-primary-foreground">
        <p className="text-sm opacity-80">{tour.zone || "Zone libre"}</p>
        <h2 className="text-2xl font-bold capitalize">{formatDate(tour.tour_date)}</h2>
        {tour.note && <p className="mt-1 text-sm opacity-80">{tour.note}</p>}
        <p className="mt-3 text-sm">{stops.length} arrêt(s) · {stops.filter((s) => s.status === "collected").length} collecté(s) · {formatFcfa(total)} payés</p>
        <p className="mt-1 text-sm">{incidents.data?.filter((i) => i.kind === "cancelled").length ?? 0} annulation(s) · {incidents.data?.filter((i) => i.kind === "not_collected").length ?? 0} non collecté(s)</p>
      </div>

      <ul className="mt-5 space-y-3">
        {stops.map((d, i) => (
          <Stop key={d.id} index={i + 1} d={d} material={matName(d.material_id)} defaultPrice={priceFor(d.material_id)}
            editable={tour.status === "planned"} incidentAllowed={tour.tour_date <= new Date().toISOString().slice(0, 10)} onDone={refresh} onRelease={() => release.mutate(d.id)} />
        ))}
      </ul>
      {stops.length === 0 && <p className="mt-4 text-sm text-muted-foreground">Aucun arrêt. Ajoutez des ménages depuis le tableau de bord.</p>}
      {incidents.error && <p role="alert" className="mt-3 text-sm text-destructive">Suivi des incidents : {incidents.error.message}</p>}
      {(incidents.data?.length ?? 0) > 0 && <section className="mt-5">
        <h3 className="font-semibold">Arrêts à ne plus effectuer</h3>
        <ul className="mt-2 space-y-2">{incidents.data?.map((i) => <li key={i.id} className="rounded-lg border border-destructive/30 bg-destructive/5 p-3">
          <p className="text-sm font-semibold text-destructive">{i.kind === "not_collected" ? "Non collecté" : "Annulé"} · {matName(i.material_id)} · {i.estimated_kg} kg</p>
          <p className="text-sm">{i.quartier} · {reasonLabel(i.reason)}</p>
          <p className="text-xs text-muted-foreground">{i.actor === "household" ? "Ménage" : i.actor === "admin" ? "Administrateur" : "Collecteur"} · {new Date(i.created_at).toLocaleString("fr-FR")}</p>
        </li>)}</ul>
      </section>}

      {pendingWeighings && <p role="status" className="mt-4 text-sm text-muted-foreground">Synchronisez les pesées en attente avant de terminer la tournée.</p>}
      {tour.status === "planned" && (
        <div className="mt-6 grid grid-cols-2 gap-3">
          <button onClick={() => confirm("Annuler la tournée ? Les ménages non collectés redeviendront disponibles.") && setStatus.mutate("cancelled")} className="h-12 rounded-full border border-border font-semibold text-destructive">Annuler</button>
          <button disabled={pendingWeighings || setStatus.isPending} onClick={() => setStatus.mutate("done")} className="h-12 rounded-full bg-primary font-semibold text-primary-foreground disabled:opacity-50">Terminer</button>
        </div>
      )}
    </AppShell>
  );
}

type Decl = { id: string; quartier: string; city: string; address: string; note: string; estimated_kg: number; status: string; collected_kg: number | null; price_per_kg: number | null; material_id: string };

function Stop({ index, d, material, defaultPrice, editable, incidentAllowed, onDone, onRelease }: {
  index: number; d: Decl; material: string; defaultPrice?: number | undefined; editable: boolean; incidentAllowed: boolean; onDone: () => void; onRelease: () => void;
}) {
  const [open, setOpen] = useState(false);
  const [incidentOpen, setIncidentOpen] = useState(false);
  const queuedWeight = useOutbox().find((o): o is Extract<OutboxItem, { kind: "complete_stop" | "correct_weight" }> => (o.kind === "complete_stop" || o.kind === "correct_weight") && o.args._id === d.id);
  const pending = Boolean(queuedWeight);
  const [reason, setReason] = useState("");
  const [baseline, setBaseline] = useState({ kg: Number(d.collected_kg), price: Number(d.price_per_kg) });
  const correcting = d.status === "collected";
  const [kg, setKg] = useState(String(d.estimated_kg));
  const [price, setPrice] = useState(isDonation(d.note) ? "0" : defaultPrice != null ? String(defaultPrice) : "");
  const don = isDonation(d.note);
  const done = useMutation({
    mutationFn: async () => {
      if (!validWeighing(kg, don ? "0" : price) || (correcting && !validCorrection(kg, don ? "0" : price, reason))) throw new Error("Vérifiez le poids, le prix et le motif.");
      const args = { _id: d.id, _kg: Number(kg), _price: don ? 0 : Number(price) };
      if (correcting) {
        const correction = { ...args, _request: crypto.randomUUID(), _old_kg: baseline.kg, _old_price: baseline.price, _reason: reason.trim() };
        if (!navigator.onLine) { enqueue({ kind: "correct_weight", args: correction }); return "queued"; }
        try { await correctWeight(correction); } catch (error) {
          if (isNetworkError(error)) { enqueue({ kind: "correct_weight", args: correction }); return "queued"; }
          throw error;
        }
        return "sent";
      }
      if (!navigator.onLine) { enqueue({ kind: "complete_stop", args }); return "queued"; }
      const { error } = await supabase.rpc("complete_stop", args);
      if (error) {
        if (isNetworkError(error)) { enqueue({ kind: "complete_stop", args }); return "queued"; }
        throw error;
      }
      return "sent";
    },
    onSuccess: (r) => {
      toast.success(r === "queued" ? "Pesée gardée sur le téléphone, envoi au retour du réseau" : correcting ? "Pesée rectifiée" : "Collecte enregistrée");
      setOpen(false); if (r === "sent") onDone();
    },
    onError: (e: Error) => toast.error(e.message),
  });
  const report = useMutation({
    mutationFn: async ({ code, detail }: { code: string; detail: string }) => {
      if (!navigator.onLine) throw new Error("Reconnectez-vous pour confirmer l’incident. L’arrêt reste actif.");
      await cancellationRpc("report_stop_incident", { _id: d.id, _reason: code, _detail: detail });
    },
    onSuccess: () => { setIncidentOpen(false); toast.success("Incident enregistré, arrêt clôturé sans pesée"); onDone(); },
    onError: (e: Error) => toast.error(e.message),
  });
  return (
    <li className="rounded-2xl border border-border bg-card p-4">
      <div className="grid grid-cols-[auto_minmax(0,1fr)_auto] items-start gap-3">
        <span className="flex h-8 w-8 items-center justify-center rounded-full bg-secondary text-sm font-bold text-primary">{index}</span>
        <div className="min-w-0">
          <p className="truncate font-semibold">{material}</p>
          {don && <span className="mt-0.5 inline-block rounded-full bg-secondary px-2 py-0.5 text-[11px] font-semibold text-primary">🎁 Don solidaire · rien à payer</span>}
          <p className="text-sm text-muted-foreground">Estimation du ménage : {Number(d.estimated_kg)} kg</p>
          <p className="mt-1 flex items-start gap-1 text-sm"><MapPin className="mt-0.5 h-4 w-4 shrink-0 text-primary" /><a className="underline decoration-dotted" href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${d.address} ${d.quartier} ${d.city} Togo`)}`} target="_blank" rel="noreferrer">{d.quartier}, {d.city}{d.address ? ` — ${d.address}` : ""}</a></p>
          {stripIntent(d.note) && <p className="mt-1 text-xs text-muted-foreground">{stripIntent(d.note)}</p>}
        </div>
        <StatusBadge status={d.status} />
      </div>
      <DeclarationPhoto id={d.id} />
      {d.status === "collected" && (
        <p className="mt-3 text-sm font-semibold text-primary">{don ? `${Number(d.collected_kg)} kg collectés · Don solidaire` : <>{Number(d.collected_kg)} kg × {formatFcfa(Number(d.price_per_kg))} = {formatFcfa(Number(d.collected_kg) * Number(d.price_per_kg))}</>}</p>
      )}
      {editable && correcting && !open && !pending && <Button variant="outline" className="mt-3 min-h-11" onClick={() => { setKg(String(d.collected_kg ?? "")); setPrice(don ? "0" : String(d.price_per_kg ?? "")); setReason(""); setBaseline({ kg: Number(d.collected_kg), price: Number(d.price_per_kg) }); setOpen(true); }}>Rectifier la pesée</Button>}
      {pending && (
        <p className="mt-3 rounded-xl bg-warning p-2 text-sm font-semibold text-warning-foreground">Pesée enregistrée hors connexion : {don ? `${queuedWeight?.args._kg} kg (don)` : `${queuedWeight?.args._kg} kg × ${queuedWeight?.args._price} F`} — en attente d'envoi</p>
      )}
      {editable && d.status === "scheduled" && !open && !pending && (
        <div className="mt-3 flex flex-wrap gap-2">
          <button onClick={() => setOpen(true)} className="flex min-h-12 flex-1 items-center justify-center gap-1 rounded-full bg-primary py-3 text-sm font-semibold text-primary-foreground"><Check className="h-4 w-4" /> Collecté</button>
          <button onClick={onRelease} className="rounded-full border border-border px-4 py-2.5 text-sm font-semibold text-muted-foreground">Retirer</button>
          {incidentAllowed && <Button variant="outline" className="min-h-11 w-full" onClick={() => setIncidentOpen(true)}>Signaler un incident</Button>}
        </div>
      )}
      {open && (
        <div className="mt-3 space-y-2 rounded-xl bg-muted p-3">
          {correcting && <><p className="text-sm font-semibold">Rectifier la pesée</p><p className="text-xs text-muted-foreground">L’estimation du ménage reste inchangée. Cette correction est enregistrée dans l’historique.</p><label className="block text-xs font-semibold">Motif de la correction<Input value={reason} maxLength={300} onChange={e => setReason(e.target.value)} className="mt-1 bg-card" /></label></>}
          {don && <p className="rounded-lg bg-secondary px-3 py-2 text-sm font-semibold text-secondary-foreground">🎁 Don solidaire · 0 FCFA</p>}
          <div className={`grid gap-2 ${don ? "grid-cols-1" : "grid-cols-2"}`}>
            <label className="text-xs font-semibold">Poids réel (kg)<Input type="number" inputMode="decimal" value={kg} onChange={(e) => setKg(e.target.value)} className="mt-1 h-11 rounded-xl bg-card" /></label>
            {!don && <label className="text-xs font-semibold">Prix (F/kg)<Input type="number" inputMode="numeric" value={price} onChange={(e) => setPrice(e.target.value)} className="mt-1 h-11 rounded-xl bg-card" /></label>}
          </div>
          <div className="grid grid-cols-4 gap-2">
            {[-1, 1, 5, 10].map((n) => (
              <button key={n} type="button" onClick={() => setKg(String(Math.max(0, Math.round((Number(kg) || 0) * 10 + n * 10) / 10)))}
                className="min-h-12 rounded-xl bg-card text-sm font-bold active:bg-secondary">{n > 0 ? `+${n}` : n} kg</button>
            ))}
          </div>
          {Number(kg) > 0 && Number(price) >= 0 && price !== "" && <p className="text-sm font-semibold">{don ? "Don solidaire : rien à payer" : `À payer : ${formatFcfa(Number(kg) * Number(price))}`}</p>}
          <div className="flex gap-2">
            <button disabled={!validWeighing(kg, don ? "0" : price) || (correcting && !validCorrection(kg, don ? "0" : price, reason)) || done.isPending} onClick={() => done.mutate()} className="min-h-12 flex-1 rounded-full bg-primary py-3 text-sm font-semibold text-primary-foreground disabled:opacity-50">{done.isPending ? "Enregistrement…" : correcting ? "Enregistrer la correction" : "Valider"}</button>
            <button onClick={() => setOpen(false)} className="rounded-full px-4 text-sm font-semibold text-muted-foreground">Fermer</button>
          </div>
        </div>
      )}
      {incidentOpen && <ReasonDialog open incident onClose={() => setIncidentOpen(false)} busy={report.isPending} warning="Cet arrêt sera clôturé sans poids collecté ni paiement. Le ménage verra le motif." onConfirm={(code, detail) => report.mutate({ code, detail })} />}
    </li>
  );
}
