import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { canTrackAnalytics, readAnalyticsConsent, saveAnalyticsConsent, startAnalytics, stopAnalytics, type AnalyticsConsent as Consent } from "@/lib/analytics";

export function AnalyticsConsent() {
  const [consent, setConsent] = useState<Consent | null>(null);
  const [enabled, setEnabled] = useState(false);
  const [editing, setEditing] = useState(false);
  const measurementId = import.meta.env['VITE_LOVABLE_CONNECTOR_GOOGLE_ANALYTICS_API_KEY'] as string | undefined;

  useEffect(() => {
    if (!measurementId || !canTrackAnalytics(window.location.hostname, import.meta.env.PROD, window.self === window.top)) return;
    setEnabled(true);
    const saved = readAnalyticsConsent();
    setConsent(saved);
    startAnalytics(measurementId, saved);
  }, [measurementId]);

  function choose(value: Consent) {
    if (!measurementId) return;
    saveAnalyticsConsent(value);
    setConsent(value);
    setEditing(false);
    if (value === "accepted") startAnalytics(measurementId, value);
    else stopAnalytics(measurementId);
  }

  if (!enabled) return null;
  if (consent && !editing) return (
    <div className="border-t border-border bg-background px-4 py-2 text-center">
      <Button variant="link" size="sm" onClick={() => setEditing(true)}>Préférences de confidentialité</Button>
    </div>
  );
  return (
    <section aria-label="Consentement à la mesure d’audience" className="fixed inset-x-0 bottom-0 z-50 border-t border-border bg-background px-4 py-4 pb-[max(1rem,env(safe-area-inset-bottom))] shadow-lg">
      <div className="mx-auto flex max-w-5xl flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <p className="max-w-2xl text-sm text-foreground">Autorisez-vous Google Analytics à mesurer les visites et le temps de consultation ? Votre choix n’affecte pas l’accès à RecycHub.</p>
        <div className="flex shrink-0 gap-2">
          <Button variant="outline" className="min-h-11 flex-1" onClick={() => choose("declined")}>Refuser</Button>
          <Button variant="outline" className="min-h-11 flex-1" onClick={() => choose("accepted")}>Accepter</Button>
        </div>
      </div>
    </section>
  );
}