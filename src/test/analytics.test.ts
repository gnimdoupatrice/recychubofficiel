import { afterEach, describe, expect, it, vi } from "vitest";
import { canTrackAnalytics, CONSENT_KEY, lookerEmbedUrl, readAnalyticsConsent, saveAnalyticsConsent, startAnalytics, stopAnalytics } from "@/lib/analytics";

afterEach(() => {
  document.getElementById("recychub-google-analytics")?.remove();
  localStorage.clear();
  delete window.gtag;
  delete window.dataLayer;
});

describe("Analytics privacy", () => {
  it("does not load Google before explicit acceptance", () => {
    expect(startAnalytics("G-TEST123", null)).toBe(false);
    expect(startAnalytics("G-TEST123", "declined")).toBe(false);
    expect(document.getElementById("recychub-google-analytics")).toBeNull();
    expect(window.dataLayer).toBeUndefined();
  });
  it("initializes once after acceptance, without manual page views", () => {
    expect(startAnalytics("G-TEST123", "accepted")).toBe(true);
    startAnalytics("G-TEST123", "accepted");
    expect(document.querySelectorAll("#recychub-google-analytics")).toHaveLength(1);
    const queue = window.dataLayer?.map((entry) => Array.from(entry as ArrayLike<unknown>)) ?? [];
    expect(queue.filter((entry) => entry[0] === "config")).toHaveLength(1);
    expect(queue.some((entry) => entry[1] === "page_view")).toBe(false);
  });
  it("stores refusal and allows withdrawal", () => {
    saveAnalyticsConsent("declined");
    expect(readAnalyticsConsent()).toBe("declined");
    expect(localStorage.getItem(CONSENT_KEY)).toBe("declined");
    window.gtag = vi.fn();
    stopAnalytics("G-TEST123");
    expect((window as unknown as Record<string, unknown>)["ga-disable-G-TEST123"]).toBe(true);
    expect(window.gtag).toHaveBeenCalledWith("consent", "update", expect.objectContaining({ analytics_storage: "denied" }));
  });
  it("excludes development, embedded previews and preview hosts", () => {
    expect(canTrackAnalytics("localhost", true, true)).toBe(false);
    expect(canTrackAnalytics("id-preview--abc.lovable.app", true, true)).toBe(false);
    expect(canTrackAnalytics("app-git-feature-team.vercel.app", true, true)).toBe(false);
    expect(canTrackAnalytics("recychub.vercel.app", false, true)).toBe(false);
    expect(canTrackAnalytics("recychub.vercel.app", true, false)).toBe(false);
    expect(canTrackAnalytics("recychub.vercel.app", true, true)).toBe(true);
  });
});

describe("Looker report configuration", () => {
  it("accepts only Google Looker Studio embed URLs", () => {
    expect(lookerEmbedUrl("https://lookerstudio.google.com/embed/reporting/report-123/page/page_1")).toBe("https://lookerstudio.google.com/embed/reporting/report-123/page/page_1");
    expect(lookerEmbedUrl("https://evil.test/embed/reporting/report-123")).toBeNull();
    expect(lookerEmbedUrl("https://lookerstudio.google.com.evil.test/embed/reporting/report-123")).toBeNull();
    expect(lookerEmbedUrl("https://user:pass@lookerstudio.google.com/embed/reporting/report-123")).toBeNull();
    expect(lookerEmbedUrl("https://lookerstudio.google.com/reporting/report-123")).toBeNull();
    expect(lookerEmbedUrl(undefined)).toBeNull();
  });
});