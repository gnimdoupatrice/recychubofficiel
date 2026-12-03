import { useEffect, useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { AlertTriangle, Clock3, ExternalLink, RefreshCw, WifiOff } from "lucide-react";
import { getPendingOverview, filterPending, groupPending, delayLevel, matchingTours, coordinationLink, quartierLabel, EMPTY_FILTERS, type PendingFilters } from "@/lib/admin-pending";
import { materialDisplay } from "@/lib/declaration-form";
import { useOnline } from "@/lib/offline";
import { formatDate } from "@/lib/auth";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Label } from "@/components/ui/label";

const labels = { recent: "Moins de 48 h", late: "48 h ou plus", priority: "7 jours ou plus", unknown: "Date inconnue" };
function materialLabel(id: string) { return materialDisplay({ id, name: id, category: "" }).label; }
const number = new Intl.NumberFormat("fr-FR", { maximumFractionDigits: 1 });

export function AdminPending() {
  const online = useOnline();
  const [now, setNow] = useState(Date.now);
  const [filters, setFilters] = useState<PendingFilters>(EMPTY_FILTERS);
  const [collectorId, setCollectorId] = useState("");
  const [prepared, setPrepared] = useState(false);
  const query = useQuery({ queryKey: ["admin", "pending-overview"], queryFn: getPendingOverview, refetchInterval: online ? 60_000 : false, retry: false });
  useEffect(() => { const id = window.setInterval(() => setNow(Date.now()), 60_000); return () => window.clearInterval(id); }, []);
  const rows = query.data?.declarations ?? [];
  const filtered = useMemo(() => filterPending(rows, filters, now), [rows, filters, now]);
  const groups = useMemo(() => groupPending(filtered), [filtered]);
  const collector = query.data?.collectors.find((item) => item.id === collectorId);
  const link = collector ? coordinationLink(collector.phone, filtered) : null;
  const stale = !online || Boolean(query.error) || now - query.dataUpdatedAt > 90_000;
  const setFilter = (key: keyof PendingFilters, value: string) => { setFilters((previous) => ({ ...previous, [key]: value })); setPrepared(false); };
  const data = query.data;

  return <section role="tabpanel" id="panel-pending" aria-labelledby="tab-pending" className="mt-4 space-y-4">
    <div className="flex items-start justify-between gap-3">
      <div className="min-w-0"><h2 className="font-display text-lg font-semibold">À prendre en charge</h2>
        <p className="mt-1 text-xs text-muted-foreground">Ventes et dons sans collecteur · délais de suivi, sans garantie de passage.</p>
        {data && <p className="mt-1 text-xs text-muted-foreground">Actualisé le {new Date(data.generated_at).toLocaleString("fr-FR")}{stale ? " · Données non actualisées" : ""}</p>}
      </div>
      <Button variant="outline" size="icon" className="size-11 shrink-0" aria-label="Actualiser le suivi" title="Actualiser le suivi" disabled={!online || query.isFetching} onClick={() => { setNow(Date.now()); void query.refetch(); }}><RefreshCw className={query.isFetching ? "animate-spin" : ""} /></Button>
    </div>
    {!online && <p role="status" className="flex items-start gap-2 text-sm text-muted-foreground"><WifiOff className="size-4 shrink-0" />Hors connexion : consultation du dernier état disponible, relances désactivées.</p>}
    {query.error && <p role="alert" className="border-l-2 border-destructive pl-3 text-sm text-destructive">{query.error.message}</p>}
    {!data ? <p role="status" className="py-6 text-center text-sm text-muted-foreground">{!online ? "Aucun suivi enregistré sur ce téléphone." : query.isPending ? "Chargement du suivi…" : "Le suivi est indisponible."}</p> : <>
      <div className="grid grid-cols-3 gap-2">
        {[{ label: "En attente", value: rows.length }, { label: "48 h à 7 j", value: rows.filter((row) => delayLevel(row.created_at, now) === "late").length }, { label: "7 j ou plus", value: rows.filter((row) => delayLevel(row.created_at, now) === "priority").length }].map((item) => <div key={item.label} className="rounded-lg bg-secondary p-3"><p className="text-xs text-muted-foreground">{item.label}</p><p className="mt-1 text-xl font-bold text-secondary-foreground">{item.value}</p></div>)}
      </div>
      <div className="grid grid-cols-2 gap-3">
        <Filter id="pending-quarter" label="Quartier" value={filters.quartier} onChange={(value) => setFilter("quartier", value)} options={[["all", "Tous les quartiers"], ...[...new Set(rows.map((row) => quartierLabel(row.quartier)))].sort().map((value): [string, string] => [value, value])]} />
        <Filter id="pending-material" label="Matière" value={filters.material} onChange={(value) => setFilter("material", value)} options={[["all", "Toutes les matières"], ...[...new Set(rows.map((row) => row.material_id))].sort().map((value): [string, string] => [value, materialLabel(value)])]} />
        <Filter id="pending-intent" label="Vente / don" value={filters.intent} onChange={(value) => setFilter("intent", value)} options={[["all", "Ventes et dons"], ["sale", "Ventes"], ["donation", "Dons"]]} />
        <Filter id="pending-delay" label="Ancienneté" value={filters.delay} onChange={(value) => setFilter("delay", value)} options={[["all", "Tous les délais"], ...Object.entries(labels)]} />
      </div>
      {(Object.keys(filters) as (keyof PendingFilters)[]).some((key) => filters[key] !== "all") && <Button variant="ghost" className="min-h-11" onClick={() => { setFilters(EMPTY_FILTERS); setPrepared(false); }}>Réinitialiser les filtres</Button>}
      <div className="border-y border-border py-3">
        <h3 className="text-sm font-semibold">Synthèse par quartier</h3>
        <p className="mt-1 text-xs text-muted-foreground">{filtered.length} déclaration(s) · environ {number.format(filtered.reduce((total, row) => total + Number(row.estimated_kg), 0))} kg · selon les filtres</p>
        <ul className="mt-3 space-y-3">{groups.map((group) => <li key={group.quartier} className="border-l-2 border-primary pl-3">
          <p className="text-sm font-semibold break-words">{group.quartier} · {group.count} déclaration(s)</p>
          <p className="text-xs text-muted-foreground">≈ {number.format(group.kg)} kg · {group.sales} vente(s) · {group.donations} don(s)</p>
          <p className="text-xs text-muted-foreground break-words">{group.materials.map(materialLabel).join(" · ")}</p>
        </li>)}</ul>
      </div>
      {filtered.length > 0 && <div className="space-y-3 border-b border-border pb-4">
        <h3 className="text-sm font-semibold">Coordonner une prise en charge</h3>
        <Filter id="pending-collector" label="Collecteur à contacter" value={collectorId} onChange={(value) => { setCollectorId(value); setPrepared(false); }} options={data.collectors.map((item) => [item.id, item.name])} />
        {data.collectors.length === 0 && <p className="text-xs text-muted-foreground">Aucun compte collecteur disponible.</p>}
        {collector && !link && <p className="text-xs text-destructive">Ce collecteur ne dispose pas d’un numéro WhatsApp valide.</p>}
        {link && online && !stale ? <Button asChild className="min-h-11 w-full"><a href={link} target="_blank" rel="noreferrer" onClick={() => setPrepared(true)}><ExternalLink />Préparer la relance WhatsApp</a></Button> : <Button disabled className="min-h-11 w-full"><ExternalLink />Préparer la relance WhatsApp</Button>}
        {prepared && <p role="status" className="text-xs text-muted-foreground">Relance préparée ; l’envoi et l’acceptation par le collecteur ne sont pas confirmés.</p>}
      </div>}
      <h3 className="text-sm font-semibold">Déclarations · les plus anciennes d’abord</h3>
      {filtered.length === 0 && <p className="py-5 text-center text-sm text-muted-foreground">{rows.length === 0 ? "Aucune déclaration en attente de collecteur." : "Aucune déclaration ne correspond aux filtres."}</p>}
      <ul className="space-y-2">{filtered.map((row) => {
        const level = delayLevel(row.created_at, now);
        const tours = matchingTours(data.tours, row.quartier, now);
        return <li key={row.id} className="rounded-lg border border-border bg-card p-3">
          <div className="flex flex-wrap items-start justify-between gap-2"><p className="font-semibold">{materialLabel(row.material_id)} · ≈ {number.format(Number(row.estimated_kg))} kg</p><span className="rounded-full bg-secondary px-2 py-1 text-xs text-secondary-foreground">{row.donation ? "Don" : "Vente"}</span></div>
          <p className="mt-1 break-words text-xs text-muted-foreground">{quartierLabel(row.quartier)} · {Number.isFinite(Date.parse(row.created_at)) ? new Date(row.created_at).toLocaleString("fr-FR") : "Date inconnue"}</p>
          <p className={`mt-2 flex items-center gap-1.5 text-xs font-medium ${level === "priority" ? "text-destructive" : "text-muted-foreground"}`}>{level === "priority" ? <AlertTriangle className="size-3.5" /> : <Clock3 className="size-3.5" />}{labels[level]}{stale ? " · À revalider" : ""}</p>
          <div className="mt-2 border-t border-border pt-2 text-xs text-muted-foreground">{tours.length === 0 ? "Aucune tournée à venir dans ce quartier." : tours.map((tour) => <p key={tour.id} className="break-words">{data.collectors.find((item) => item.id === tour.company_id)?.name ?? "Collecteur"} · {formatDate(tour.tour_date)}</p>)}</div>
        </li>;
      })}</ul>
    </>}
  </section>;
}

function Filter({ id, label, value, options, onChange }: { id: string; label: string; value: string; options: [string, string][]; onChange: (value: string) => void }) {
  return <div className="min-w-0 space-y-1"><Label htmlFor={id} className="text-xs">{label}</Label><Select value={value} onValueChange={onChange}><SelectTrigger id={id} className="min-h-11 w-full min-w-0 [&>span]:truncate"><SelectValue placeholder="Choisir un collecteur" /></SelectTrigger><SelectContent>{options.map(([key, text]) => <SelectItem key={key} value={key}>{text}</SelectItem>)}</SelectContent></Select></div>;
}