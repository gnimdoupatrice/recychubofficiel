import { useEffect, useState } from "react";
import { BarChart3, ExternalLink, RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { lookerEmbedUrl } from "@/lib/analytics";

export function AdminAudience() {
  const url = lookerEmbedUrl(import.meta.env['VITE_LOOKER_STUDIO_EMBED_URL'] as string | undefined);
  const [online, setOnline] = useState(true);
  const [loaded, setLoaded] = useState(false);
  const [slow, setSlow] = useState(false);
  const [reload, setReload] = useState(0);
  useEffect(() => {
    const update = () => setOnline(navigator.onLine);
    update();
    window.addEventListener("online", update);
    window.addEventListener("offline", update);
    return () => { window.removeEventListener("online", update); window.removeEventListener("offline", update); };
  }, []);
  useEffect(() => {
    setLoaded(false);
    setSlow(false);
    if (!url || !online) return;
    const timer = window.setTimeout(() => setSlow(true), 15000);
    return () => window.clearTimeout(timer);
  }, [url, online, reload]);

  return (
    <section id="panel-audience" role="tabpanel" aria-labelledby="tab-audience" className="mt-4 min-w-0">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <h2 className="flex items-center gap-2 text-lg font-semibold"><BarChart3 className="size-5 text-primary" />Audience</h2>
        {url && online && <div className="flex gap-2">
          <Button variant="outline" size="icon" aria-label="Actualiser le rapport" title="Actualiser le rapport" onClick={() => setReload((value) => value + 1)}><RefreshCw /></Button>
          <Button variant="outline" asChild><a href={url.replace("/embed/reporting/", "/reporting/")} target="_blank" rel="noopener noreferrer"><ExternalLink />Ouvrir dans Google</a></Button>
        </div>}
      </div>
      {!url ? <div className="border-y border-border py-10 text-center">
        <h3 className="font-semibold">Rapport non configuré</h3>
        <p className="mx-auto mt-2 max-w-lg text-sm text-muted-foreground">Le rapport Looker Studio n’est pas encore relié. Aucune donnée d’audience n’est affichée.</p>
        <Button className="mt-4" variant="outline" asChild><a href="https://lookerstudio.google.com/" target="_blank" rel="noopener noreferrer"><ExternalLink />Looker Studio</a></Button>
      </div> : !online ? <p role="status" className="border-y border-border py-8 text-center text-muted-foreground">Le rapport d’audience nécessite une connexion Internet.</p> : <>
        {(!loaded || slow) && <p role="status" className="mb-3 text-sm text-muted-foreground">{slow ? "Le rapport tarde à répondre. Vous pouvez l’actualiser ou l’ouvrir dans Google." : "Chargement du rapport Google…"}</p>}
        <iframe key={reload} src={url} title="Rapport d’audience RecycHub — Looker Studio" className="h-[min(80dvh,900px)] min-h-[480px] w-full rounded-md border border-border bg-background" loading="lazy" referrerPolicy="no-referrer" allowFullScreen onLoad={() => { setLoaded(true); setSlow(false); }} />
      </>}
    </section>
  );
}