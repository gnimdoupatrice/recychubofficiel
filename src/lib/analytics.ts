export type AnalyticsConsent = "accepted" | "declined";
// A new destination needs a fresh choice, not the former Google consent.
export const CONSENT_KEY = "recychub-own-audience-consent-v1";

export function canTrackAnalytics(hostname: string, production: boolean, topLevel: boolean): boolean {
  return production && topLevel && hostname !== "localhost" && hostname !== "127.0.0.1"
    && !hostname.startsWith("id-preview--") && !hostname.startsWith("preview--")
    && !["lovableproject.com", "lovableproject-dev.com", "beta.lovable.dev", "vercel.app"].some(
      (host) => host === "vercel.app" ? hostname.includes("-git-") && hostname.endsWith(".vercel.app") : hostname === host || hostname.endsWith(`.${host}`),
    );
}
export function readAnalyticsConsent(): AnalyticsConsent | null {
  try { const value = localStorage.getItem(CONSENT_KEY); return value === "accepted" || value === "declined" ? value : null; }
  catch { return null; }
}
export function saveAnalyticsConsent(consent: AnalyticsConsent) {
  try { localStorage.setItem(CONSENT_KEY, consent); } catch { /* The choice still applies to the open page. */ }
}

/** Only route labels are sent, never query strings, account IDs or arbitrary URLs. */
export function audiencePath(path: string): string | null {
  if (["/", "/auth", "/declarer", "/prix", "/tableau-de-bord"].includes(path)) return path;
  if (/^\/tournees\/[^/]+$/.test(path)) return "/tournees/:id";
  return null;
}
export function audienceSource(referrer: string, origin: string): string {
  if (!referrer) return "direct";
  try { const url = new URL(referrer); return url.origin === origin ? "direct" : url.hostname.toLowerCase().slice(0, 128); }
  catch { return "direct"; }
}
export function audienceDevice(width: number): "mobile" | "tablet" | "desktop" {
  return width < 768 ? "mobile" : width < 1024 ? "tablet" : "desktop";
}
/** Cumulative foreground time; retries cannot double-count it. */
export class ActiveClock {
  private total = 0;
  private since: number | null = null;
  constructor(private now: () => number) {}
  setActive(active: boolean) {
    if (this.since !== null) this.total += Math.max(0, this.now() - this.since);
    this.since = active ? this.now() : null;
  }
  seconds() { return Math.floor((this.total + (this.since === null ? 0 : Math.max(0, this.now() - this.since))) / 1000); }
}
export function formatAudienceDuration(seconds: number): string {
  const safe = Math.max(0, Math.round(seconds));
  return safe < 60 ? `${safe} s` : `${Math.floor(safe / 60)} min ${safe % 60} s`;
}
