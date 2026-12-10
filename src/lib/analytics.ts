export type AnalyticsConsent = "accepted" | "declined";
export const CONSENT_KEY = "recychub-analytics-consent";

declare global {
  interface Window {
    dataLayer?: unknown[];
    gtag?: (...args: unknown[]) => void;
  }
}

export function canTrackAnalytics(hostname: string, production: boolean, topLevel: boolean): boolean {
  return production && topLevel && hostname !== "localhost" && hostname !== "127.0.0.1"
    && !hostname.startsWith("id-preview--") && !hostname.startsWith("preview--")
    && !["lovableproject.com", "lovableproject-dev.com", "beta.lovable.dev", "vercel.app"].some(
      (host) => host === "vercel.app" ? hostname.includes("-git-") && hostname.endsWith(".vercel.app") : hostname === host || hostname.endsWith(`.${host}`),
    );
}

export function readAnalyticsConsent(): AnalyticsConsent | null {
  try {
    const value = localStorage.getItem(CONSENT_KEY);
    return value === "accepted" || value === "declined" ? value : null;
  } catch { return null; }
}

export function saveAnalyticsConsent(consent: AnalyticsConsent) {
  try { localStorage.setItem(CONSENT_KEY, consent); } catch { /* Choice still applies to this page. */ }
}

export function startAnalytics(measurementId: string, consent: AnalyticsConsent | null): boolean {
  if (consent !== "accepted" || !/^G-[A-Z0-9]+$/.test(measurementId)) return false;
  const state = window as unknown as Record<string, unknown>;
  state[`ga-disable-${measurementId}`] = false;
  if (document.getElementById("recychub-google-analytics")) {
    window.gtag?.("consent", "update", { analytics_storage: "granted", ad_storage: "denied", ad_user_data: "denied", ad_personalization: "denied" });
    return true;
  }
  window.dataLayer = window.dataLayer || [];
  window.gtag = function () {
    // Google requires the Arguments object, not an array, in the queue.
    window.dataLayer?.push(arguments);
  };
  window.gtag("consent", "default", { analytics_storage: "granted", ad_storage: "denied", ad_user_data: "denied", ad_personalization: "denied" });
  window.gtag("set", "developer_id.dZjgwMW", true);
  window.gtag("js", new Date());
  window.gtag("config", measurementId, {
    allow_google_signals: false,
    allow_ad_personalization_signals: false,
    page_location: window.location.origin + window.location.pathname,
  });
  const script = document.createElement("script");
  script.id = "recychub-google-analytics";
  script.async = true;
  script.src = `https://www.googletagmanager.com/gtag/js?id=${encodeURIComponent(measurementId)}`;
  document.head.appendChild(script);
  return true;
}

export function stopAnalytics(measurementId: string) {
  const state = window as unknown as Record<string, unknown>;
  state[`ga-disable-${measurementId}`] = true;
  window.gtag?.("consent", "update", { analytics_storage: "denied", ad_storage: "denied", ad_user_data: "denied", ad_personalization: "denied" });
  for (const cookie of document.cookie.split(";")) {
    const name = cookie.trim().split("=")[0];
    if (!name || !/^_ga(?:_|$)/.test(name)) continue;
    document.cookie = `${name}=; Max-Age=0; path=/`;
    const parts = window.location.hostname.split(".");
    for (let index = 0; index < parts.length - 1; index++) {
      document.cookie = `${name}=; Max-Age=0; path=/; domain=.${parts.slice(index).join(".")}`;
    }
  }
}

export function lookerEmbedUrl(value: string | undefined): string | null {
  if (!value) return null;
  try {
    const url = new URL(value);
    if (url.protocol !== "https:" || url.hostname !== "lookerstudio.google.com" || url.username || url.password || url.port) return null;
    if (!/^\/embed\/reporting\/[a-zA-Z0-9_-]+(?:\/page\/[a-zA-Z0-9_-]+)?\/?$/.test(url.pathname)) return null;
    return url.origin + url.pathname;
  } catch { return null; }
}