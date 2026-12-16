import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { LoaderCircle } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { useMe } from "@/lib/auth";
import { encodeNote, type Intent } from "@/lib/declaration-form";
import { enqueuePhotoDeclaration, isNetworkError } from "@/lib/offline";
import { materialDisplay, validDeclaration } from "@/lib/declaration-form";
import { AppShell } from "@/components/AppShell";
import { compressPhoto } from "@/lib/declaration-photo";
import { declarationRpc, sendPhotoDeclaration, type PhotoDeclaration } from "@/lib/declaration-api";
import { MaterialIcon } from "@/components/MaterialIcon";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { QuartierSelect } from "@/components/QuartierSelect";

export const Route = createFileRoute("/_authenticated/declarer")({
  head: () => ({ meta: [
    { title: "Déclarer mes déchets — RecycHub Togo" },
    { name: "description", content: "Déclarez vos déchets recyclables, leur poids et votre quartier à Kara pour une collecte à domicile." },
    { property: "og:title", content: "Déclarer mes déchets — RecycHub Togo" },
    { property: "og:description", content: "Plastique et métal : déclarez votre quantité en kilos à Kara." },
    { property: "og:type", content: "website" },
    { name: "twitter:card", content: "summary" },
  ] }),
  component: Declare,
});

function Declare() {
  const navigate = useNavigate();
  const qc = useQueryClient();
  const { data: me } = useMe();
  const { data: mats = [], isPending, isError, refetch } = useQuery({
    queryKey: ["materials"],
    queryFn: async () => {
      const { data, error } = await supabase.from("materials").select("*").order("sort");
      if (error) throw error;
      return data ?? [];
    },
    staleTime: Infinity,
  });
  const companies = useQuery({ queryKey: ["declaration-companies"], queryFn: () => declarationRpc("declaration_companies", {}), retry: false });
  const [target, setTarget] = useState("");
  const [photo, setPhoto] = useState<Blob | null>(null);
  const [preview, setPreview] = useState("");
  const [preparing, setPreparing] = useState(false);
  const [photoError, setPhotoError] = useState("");
  const [draftId, setDraftId] = useState("");
  useEffect(() => {
    if (!photo) { setPreview(""); return; }
    const url = URL.createObjectURL(photo); setPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [photo]);
  async function choosePhoto(file: File | undefined) {
    if (!file) return;
    setPreparing(true); setPhotoError(""); setPhoto(null);
    try { setPhoto(await compressPhoto(file)); }
    catch (error) { setPhotoError(error instanceof Error ? error.message : "Photo illisible. Réessayez."); }
    finally { setPreparing(false); }
  }
  const [category, setCategory] = useState("");
  const [material, setMaterial] = useState("");
  const [kg, setKg] = useState("");
  const [quartier, setQuartier] = useState("");
  const [address, setAddress] = useState("");
    const [intent, setIntent] = useState<Intent>("sale");
  const cats = [...new Set(mats.map((m) => m.category))];
  const activeCategory = category || cats[0] || "";
  const selected = mats.find((m) => m.id === material);

  useEffect(() => {
    const profile = me?.profile;
    if (!profile) return;
    setQuartier((q) => q || profile.quartier);
    setAddress((a) => a || profile.address);
  }, [me]);

  const save = useMutation({
    mutationFn: async () => {
      if (!me || me.role !== "household" || !validDeclaration(material, kg, quartier)) throw new Error("Vérifiez la matière, le poids et le quartier.");
      if (!photo || preparing) throw new Error("Ajoutez une photo de vos déchets.");
      if (target && !companies.data?.some((c) => c.id === target)) throw new Error("Choisissez une entreprise disponible.");
      const id = draftId || crypto.randomUUID(); setDraftId(id);
      const row: PhotoDeclaration = { id, user_id: me.id, material_id: material, estimated_kg: Number(kg), quartier: quartier.trim(), city: me.profile?.city ?? "Kara", address: address.trim(), note: encodeNote("", intent), target_company_id: target || null };
      if (!navigator.onLine) { await enqueuePhotoDeclaration(row, photo); return "queued"; }
      try { await sendPhotoDeclaration(row, photo); }
      catch (error) {
        if (isNetworkError(error)) { await enqueuePhotoDeclaration(row, photo); return "queued"; }
        throw error;
      }
      return "sent";
    },
    onSuccess: (result) => {
      toast.success(result === "queued" ? "Enregistré sur votre téléphone · En attente de réseau" : intent === "donation" ? "Merci pour votre don ! Un collecteur passera gratuitement." : "Déclaration envoyée ! Vous serez prévenu de la date de passage.");
      qc.invalidateQueries({ queryKey: ["my-declarations"] });
      navigate({ to: "/tableau-de-bord" });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  if (me && me.role !== "household") return <AppShell title="Déclarer"><p className="text-muted-foreground">Cette page est réservée aux ménages.</p></AppShell>;

  return (
    <AppShell title="Déclarer">
      <form onSubmit={(e) => { e.preventDefault(); save.mutate(); }} className="flex flex-col gap-4">
        <div role="group" aria-label="Que voulez-vous faire ?" className="grid grid-cols-2 gap-1.5 rounded-full bg-muted p-1">
          {([["sale", "💰 À vendre", "Payé en cash"], ["donation", "🎁 Don solidaire", "Enlèvement gratuit"]] as const).map(([v, t, sub]) => (
            <button key={v} type="button" aria-pressed={intent === v} onClick={() => setIntent(v)} className={`flex min-h-11 flex-col items-center justify-center rounded-full px-2 text-sm font-semibold leading-tight transition-colors focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none ${intent === v ? "bg-card text-primary shadow-sm" : "text-muted-foreground"}`}>
              <span>{t}</span><span className="text-[11px] font-normal">{sub}</span>
            </button>
          ))}
        </div>
        <section aria-labelledby="material-title">
          <h2 id="material-title" className="mb-1 text-sm font-bold">Matière</h2>
          <div role="tablist" aria-label="Catégories de déchets" className="mb-1.5 grid gap-1 rounded-full bg-muted p-1" style={{ gridTemplateColumns: `repeat(${Math.max(cats.length, 1)}, minmax(0, 1fr))` }}>
            {cats.map((c) => { const on = activeCategory === c; const n = mats.filter((m) => m.category === c).length; return <button key={c} type="button" role="tab" aria-selected={on} onClick={() => { setCategory(c); setMaterial(""); }} className={`flex min-h-11 items-center justify-center gap-1.5 rounded-full px-2 text-sm font-semibold transition-colors focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none ${on ? "bg-card text-primary shadow-sm" : "text-muted-foreground hover:text-foreground"}`}><MaterialIcon hint={c} className="size-4 shrink-0" /><span className="truncate">{c}</span><span className="text-[11px] font-normal opacity-70">· {n}</span></button>; })}
          </div>
          <div role="group" aria-label="Matières recyclables" className="flex flex-wrap justify-center gap-1.5">
            {mats.filter((m) => m.category === activeCategory).map((m) => {
              const display = materialDisplay(m);
              return <Button key={m.id} type="button" variant="outline" aria-pressed={material === m.id} title={display.detail} onClick={() => setMaterial(m.id)} className={`h-12 min-w-0 basis-[calc((100%-0.75rem)/3)] justify-center gap-1 rounded-lg px-1 text-center text-xs whitespace-normal leading-tight ${material === m.id ? "border-primary bg-secondary text-secondary-foreground hover:bg-secondary" : "hover:bg-muted hover:text-foreground"}`}><MaterialIcon hint={`${m.category} ${m.id}`} className="size-4 shrink-0" /><span>{display.label}</span></Button>;
            })}
          </div>
          <p className={`mx-auto mt-1.5 min-h-6 w-fit max-w-full rounded-full px-3 py-1 text-center text-xs leading-4 text-balance ${selected ? "bg-secondary/70 text-secondary-foreground" : "text-muted-foreground"}`}>{selected ? `💡 ${materialDisplay(selected).detail}` : isPending ? "Chargement des matières…" : "\u00a0"}</p>
          {isError && <Button type="button" variant="link" onClick={() => refetch()}>Recharger les matières</Button>}
        </section>
        <div className="grid grid-cols-[minmax(0,0.7fr)_minmax(0,1.3fr)] gap-2">
          <div className="space-y-1"><Label htmlFor="kg" className="text-xs font-semibold">Poids estimé (kg)</Label><Input id="kg" type="number" inputMode="decimal" min="0.01" step="any" value={kg} onChange={(e) => setKg(e.target.value)} placeholder="0" className="h-12 rounded-lg bg-card" /></div>
          <div className="space-y-1"><Label htmlFor="quarter" className="text-xs font-semibold">Quartier</Label><QuartierSelect id="quarter" placeholder="Choisir" value={quartier} onChange={setQuartier} /></div>
        </div>
        <div className="space-y-1"><Label htmlFor="address" className="text-xs font-semibold">Repère / adresse (privé)</Label><Input id="address" value={address} onChange={(e) => setAddress(e.target.value)} placeholder="Près de la pharmacie…" className="h-12 rounded-lg bg-card" /></div>
        <section aria-labelledby="photo-title" className="space-y-2 border-t border-border pt-4">
          <h2 id="photo-title" className="text-sm font-bold">Photo des déchets · obligatoire</h2>
          <p className="text-xs text-muted-foreground">Photographiez uniquement les matières, sans visage ni document personnel. La photo est allégée avant l’envoi.</p>
          <div className="grid grid-cols-2 gap-2">
            <label className="flex min-h-12 cursor-pointer items-center justify-center rounded-xl border border-primary px-2 text-center text-sm font-semibold text-primary">Prendre une photo<input aria-label="Prendre une photo" type="file" accept="image/jpeg,image/png,image/webp" capture="environment" className="sr-only" disabled={preparing || save.isPending} onChange={(e) => { void choosePhoto(e.target.files?.[0]); e.target.value = ""; }} /></label>
            <label className="flex min-h-12 cursor-pointer items-center justify-center rounded-xl border border-border px-2 text-center text-sm font-semibold">Choisir une photo<input aria-label="Choisir une photo" type="file" accept="image/jpeg,image/png,image/webp" className="sr-only" disabled={preparing || save.isPending} onChange={(e) => { void choosePhoto(e.target.files?.[0]); e.target.value = ""; }} /></label>
          </div>
          {preparing && <p role="status" className="text-sm text-muted-foreground">Préparation de la photo…</p>}
          {photoError && <p role="alert" className="text-sm text-destructive">{photoError}</p>}
          {preview && <div className="space-y-1"><img src={preview} alt="Aperçu de vos déchets" width={600} height={450} className="aspect-[4/3] max-h-56 w-full rounded-xl bg-muted object-contain" /><p className="text-xs text-primary">Photo prête · {Math.ceil((photo?.size ?? 0) / 1024)} Ko. Vous pouvez la remplacer.</p></div>}
        </section>
        <section className="space-y-2 border-t border-border pt-4">
          <Label htmlFor="company" className="text-sm font-bold">Avez-vous déjà une entreprise habituelle ?</Label>
          <p id="company-help" className="text-xs text-muted-foreground">Sélectionnez une entreprise si vous la connaissez ou travaillez déjà avec elle. Sinon, laissez « Premier collecteur disponible ».</p>
          <select id="company" aria-describedby="company-help" value={target} onChange={(e) => setTarget(e.target.value)} disabled={save.isPending} className="min-h-12 w-full min-w-0 rounded-xl border border-border bg-card px-3 text-sm">
            <option value="">Premier collecteur disponible</option>
            {(companies.data ?? []).map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
          {target && <p className="text-xs text-primary">Seule cette entreprise pourra prendre en charge votre déclaration. Aucun passage n’est garanti tant qu’elle ne l’a pas acceptée.</p>}
          {companies.isPending && <p className="text-xs text-muted-foreground">Chargement des entreprises…</p>}
          {companies.error && <p role="alert" className="text-xs text-muted-foreground">{companies.error.message} <button type="button" className="min-h-11 underline" onClick={() => companies.refetch()}>Réessayer</button></p>}
          {companies.data?.length === 0 && <p className="text-xs text-muted-foreground">Aucune entreprise disponible pour le moment.</p>}
        </section>
        <p className="text-xs text-muted-foreground">Sans réseau, la déclaration et sa photo sont gardées sur ce téléphone pour envoi ultérieur. Ne videz pas les données du navigateur avant l’envoi.</p>
        <Button type="submit" disabled={!me || !validDeclaration(material, kg, quartier) || !photo || preparing || save.isPending} className="sticky bottom-0 mt-auto h-12 w-full shrink-0 rounded-full text-sm font-semibold">{save.isPending ? <><LoaderCircle className="animate-spin" />Envoi…</> : <>{intent === "donation" ? "🎁 Donner mes déchets (gratuit)" : "💰 Vendre mes déchets"}</>}</Button>
      </form>
    </AppShell>
  );
}
