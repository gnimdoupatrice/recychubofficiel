import { useEffect, useRef, useState } from "react";
import { useLocation } from '@tanstack/react-router';
import { Button } from "@/components/ui/button";
import { ActiveClock, audienceDevice, audiencePath, audienceSource, canTrackAnalytics, readAnalyticsConsent, saveAnalyticsConsent, type AnalyticsConsent as Consent } from "@/lib/analytics";
import { recordAudience } from '@/lib/visitor-audience';
import { supabase } from '@/integrations/supabase/client';

export function AnalyticsConsent() {
  const [consent, setConsent] = useState<Consent | null>(null);
  const [enabled, setEnabled] = useState(false);
  const [editing, setEditing] = useState(false);
  const visit = useRef<string | null>(null);
  const pathname = useLocation({ select: location => location.pathname });
  useEffect(() => {
    if (!canTrackAnalytics(window.location.hostname, import.meta.env.PROD, window.self === window.top)) return;
    setEnabled(true); setConsent(readAnalyticsConsent());
  }, []);
  useEffect(() => {
    const path = audiencePath(pathname);
    if (!enabled || consent !== 'accepted' || !path) return;
    const visitId = visit.current ?? crypto.randomUUID(); visit.current = visitId;
    const viewId = crypto.randomUUID();
    const clock = new ActiveClock(() => performance.now());
    const source = audienceSource(document.referrer, window.location.origin);
    const device = audienceDevice(window.innerWidth);
    let stopped = false;
    const send = () => { if (!stopped && navigator.onLine) void recordAudience({ _visit: visitId, _view: viewId, _path: path, _source: source, _device: device, _seconds: clock.seconds() }).catch(() => false); };
    const sync = () => { clock.setActive(document.visibilityState === 'visible' && document.hasFocus()); send(); };
    sync();
    const timer = window.setInterval(() => { if (document.visibilityState === 'visible' && document.hasFocus()) send(); }, 15_000);
    const auth = supabase.auth.onAuthStateChange(() => { queueMicrotask(send); });
    document.addEventListener('visibilitychange', sync);
    window.addEventListener('focus', sync); window.addEventListener('blur', sync);
    window.addEventListener('pagehide', sync); window.addEventListener('online', send);
    return () => {
      clock.setActive(false);
      // Send on navigation, but never after withdrawal of consent.
      if (readAnalyticsConsent() === 'accepted') send();
      stopped = true; window.clearInterval(timer); auth.data.subscription.unsubscribe();
      document.removeEventListener('visibilitychange', sync);
      window.removeEventListener('focus', sync); window.removeEventListener('blur', sync);
      window.removeEventListener('pagehide', sync); window.removeEventListener('online', send);
    };
  }, [enabled, consent, pathname]);
  function choose(value: Consent) {
    saveAnalyticsConsent(value); setConsent(value); setEditing(false);
    if (value === 'declined') visit.current = null;
  }
  if (!enabled) return null;
  if (consent && !editing) return <div className="border-t border-border bg-background px-4 py-2 text-center"><Button variant="link" size="sm" onClick={() => setEditing(true)}>Préférences de confidentialité</Button></div>;
  return <section aria-label="Consentement à la mesure d’audience" className="fixed inset-x-0 bottom-0 z-50 border-t border-border bg-background px-4 py-4 pb-[max(1rem,env(safe-area-inset-bottom))] shadow-lg">
    <div className="mx-auto flex max-w-5xl flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
      <p className="max-w-2xl text-sm text-foreground">Autorisez-vous RecycHub à compter votre visite, les pages consultées et le temps actif ? Si vous êtes connecté, votre compte est compté sans afficher votre identité. Ce suivi est géré par RecycHub, sans Google Analytics. Refuser ne change pas votre accès.</p>
      <div className="flex shrink-0 gap-2"><Button variant="outline" className="min-h-11 flex-1" onClick={() => choose("declined")}>Refuser</Button><Button variant="outline" className="min-h-11 flex-1" onClick={() => choose("accepted")}>Accepter</Button></div>
    </div>
  </section>;
}
