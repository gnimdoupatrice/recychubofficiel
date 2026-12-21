import { lazy, Suspense } from 'react';
import { ClientOnly } from '@tanstack/react-router';
import { useQuery } from '@tanstack/react-query';
import { Button } from '@/components/ui/button';
import { getVisitorOverview } from '@/lib/visitor-audience';
import { formatAudienceDuration } from '@/lib/analytics';

const AudienceCharts = lazy(() => import('@/components/AudienceCharts'));

const pageLabels: Record<string, string> = { '/': 'Accueil', '/auth': 'Connexion et inscription', '/declarer': 'Déclaration', '/prix': 'Prix', '/tableau-de-bord': 'Tableau de bord', '/tournees/:id': 'Détail d’une tournée' };
const deviceLabels: Record<string, string> = { mobile: 'Téléphone', tablet: 'Tablette', desktop: 'Ordinateur' };

export function VisitorAudience({ days, online }: { days: number; online: boolean }) {
  const visitors = useQuery({ queryKey: ['admin', 'visitors', days], queryFn: () => getVisitorOverview(days), enabled: online, staleTime: 30_000, refetchInterval: online ? 60_000 : false, retry: false, meta: { private: true } });
  const data = visitors.data;
  return <section aria-labelledby="visitor-title" className="mt-6 space-y-4 rounded-2xl border border-border bg-card p-4 sm:p-5">
    <div className="grid grid-cols-[minmax(0,1fr)_auto] items-start gap-3">
      <div><h3 id="visitor-title" className="text-lg font-bold">Fréquentation du site</h3><p className="mt-1 text-xs text-muted-foreground">Suivi RecycHub autonome · sans Google Analytics · site publié uniquement</p></div>
      <Button variant="outline" size="sm" disabled={!online || visitors.isFetching} onClick={() => visitors.refetch()}>Actualiser les visites</Button>
    </div>
    {visitors.isPending && online && <p role="status" className="text-sm">Chargement de la fréquentation…</p>}
    {visitors.error && <p role="alert" className="text-sm text-destructive">{visitors.error.message} Aucun chiffre n’est affiché comme zéro faute de données.</p>}
    {!online && <p role="status" className="text-sm text-muted-foreground">Hors connexion · les chiffres ne sont pas actualisés.</p>}
    {data && <>
      <dl className="grid grid-cols-2 gap-5 border-y border-border py-5 sm:grid-cols-3">
        {[
          ['Visites', data.visits], ['Pages consultées', data.views], ['Temps actif moyen / visite', formatAudienceDuration(data.average_seconds)],
          ['Comptes connectés sur la période', data.connected_accounts], ['Visites actives récemment', data.active_visits], ['Comptes actifs récemment', data.active_accounts],
        ].map(([label, value]) => <div key={label} className="min-w-0"><dt className="text-xs text-muted-foreground">{label}</dt><dd className="mt-2 text-2xl font-semibold tabular-nums">{value}</dd></div>)}
      </dl>
      {data.visits === 0 && <p className="text-sm">Aucune visite mesurée sur cette période. Les essais dans l’aperçu et les refus de suivi ne sont pas comptés.</p>}
      <p className="text-xs leading-relaxed text-muted-foreground">Une visite correspond à une ouverture du site, puis aux pages parcourues sans rechargement. Ce n’est pas un nombre de personnes uniques : un retour ou un autre appareil peut compter à nouveau. Les comptes connectés sont dédupliqués sur la période, sans afficher leur identité.</p>
      <p className="text-xs leading-relaxed text-muted-foreground">Le temps actif ne compte que la page visible et au premier plan. « Actifs récemment » signifie un signal reçu dans les 60 dernières secondes, pas une présence garantie en direct. Le suivi nécessite le consentement ; il peut être incomplet si la connexion est coupée.</p>
      <ClientOnly fallback={<p className="text-sm">Chargement des graphiques…</p>}><Suspense fallback={<p className="text-sm">Chargement des graphiques…</p>}><AudienceCharts visitors={data} /></Suspense></ClientOnly>
      <div className="max-h-72 overflow-auto"><table className="w-full text-sm"><caption className="mb-2 text-left font-semibold">Fréquentation par jour · UTC</caption><thead><tr><th className="py-2 text-left">Jour</th><th className="text-right">Visites</th><th className="text-right">Pages</th></tr></thead><tbody>{[...data.daily].reverse().map(day => <tr key={day.day} className="border-t border-border"><th className="py-2 text-left font-normal">{new Intl.DateTimeFormat('fr-FR', { day: 'numeric', month: 'short', timeZone: 'UTC' }).format(new Date(`${day.day}T00:00:00Z`))}</th><td className="text-right tabular-nums">{day.visits}</td><td className="text-right tabular-nums">{day.views}</td></tr>)}</tbody></table></div>
      {data.pages.length > 0 && <div className="overflow-auto"><table className="w-full text-sm"><caption className="mb-2 text-left font-semibold">Pages les plus consultées</caption><thead><tr><th className="py-2 text-left">Page</th><th className="text-right">Vues</th><th className="text-right">Temps actif / vue</th></tr></thead><tbody>{data.pages.map(page => <tr key={page.path} className="border-t border-border"><th className="py-2 text-left font-normal">{pageLabels[page.path] ?? 'Autre page'}</th><td className="text-right tabular-nums">{page.views}</td><td className="text-right tabular-nums">{formatAudienceDuration(page.average_seconds)}</td></tr>)}</tbody></table></div>}
      <div className="grid gap-5 sm:grid-cols-2">
        <div><h4 className="text-sm font-semibold">Origine des visites</h4><ul className="mt-2 space-y-2 text-sm">{data.sources.map(source => <li key={source.source} className="grid grid-cols-[minmax(0,1fr)_auto] gap-2"><span className="break-all">{source.source === 'direct' ? 'Accès direct / origine inconnue' : source.source}</span><span className="tabular-nums">{source.visits}</span></li>)}</ul></div>
        <div><h4 className="text-sm font-semibold">Format d’écran</h4><ul className="mt-2 space-y-2 text-sm">{data.devices.map(device => <li key={device.device} className="flex justify-between gap-2"><span>{deviceLabels[device.device] ?? device.device}</span><span className="tabular-nums">{device.visits}</span></li>)}</ul><p className="mt-2 text-xs text-muted-foreground">Estimation selon la largeur de l’écran.</p></div>
      </div>
      <p className="text-xs text-muted-foreground">Actualisation automatique toutes les minutes. Dernier calcul : {new Date(data.generated_at).toLocaleString('fr-FR')}. Les visites de l’administration sont exclues.</p>
    </>}
  </section>;
}