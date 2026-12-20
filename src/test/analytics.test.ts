import { afterEach, describe, expect, it } from 'vitest';
import { ActiveClock, audienceDevice, audiencePath, audienceSource, canTrackAnalytics, CONSENT_KEY, formatAudienceDuration, readAnalyticsConsent, saveAnalyticsConsent } from '@/lib/analytics';
afterEach(() => localStorage.clear());
describe('First-party audience privacy and counting', () => {
  it('requires a fresh consent, ignoring the former Google choice', () => {
    localStorage.setItem('recychub-analytics-consent', 'accepted');
    expect(readAnalyticsConsent()).toBeNull();
    saveAnalyticsConsent('declined');
    expect(readAnalyticsConsent()).toBe('declined');
    expect(localStorage.getItem(CONSENT_KEY)).toBe('declined');
    saveAnalyticsConsent('accepted'); expect(readAnalyticsConsent()).toBe('accepted');
  });
  it('excludes development, embedded previews and preview hosts', () => {
    expect(canTrackAnalytics('localhost', true, true)).toBe(false);
    expect(canTrackAnalytics('id-preview--abc.lovable.app', true, true)).toBe(false);
    expect(canTrackAnalytics('app-git-feature-team.vercel.app', true, true)).toBe(false);
    expect(canTrackAnalytics('recychub.vercel.app', false, true)).toBe(false);
    expect(canTrackAnalytics('recychub.vercel.app', true, false)).toBe(false);
    expect(canTrackAnalytics('recychub.vercel.app', true, true)).toBe(true);
  });
  it('counts only foreground time, preserving cumulative values on retries', () => {
    let now = 0; const clock = new ActiveClock(() => now);
    clock.setActive(true); now = 12_000; expect(clock.seconds()).toBe(12); expect(clock.seconds()).toBe(12);
    clock.setActive(false); now = 50_000; expect(clock.seconds()).toBe(12);
    clock.setActive(true); now = 58_000; expect(clock.seconds()).toBe(20);
    clock.setActive(false); now = 80_000; expect(clock.seconds()).toBe(20);
  });
  it('omits private and unknown paths and strips tour identifiers', () => {
    expect(audiencePath('/tournees/private-id')).toBe('/tournees/:id');
    expect(audiencePath('/declarer')).toBe('/declarer');
    expect(audiencePath('/admin')).toBeNull();
    expect(audiencePath('/auth?phone=private')).toBeNull();
  });
  it('sends only a referrer host, never query or personal URL content', () => {
    expect(audienceSource('https://example.org/path?phone=123', 'https://recychub.test')).toBe('example.org');
    expect(audienceSource('https://recychub.test/path', 'https://recychub.test')).toBe('direct');
    expect(audienceSource('', 'https://recychub.test')).toBe('direct');
    expect(audienceSource('invalid', 'https://recychub.test')).toBe('direct');
  });
  it('classifies screen widths and formats active seconds', () => {
    expect(audienceDevice(390)).toBe('mobile'); expect(audienceDevice(800)).toBe('tablet'); expect(audienceDevice(1280)).toBe('desktop');
    expect(formatAudienceDuration(75)).toBe('1 min 15 s'); expect(formatAudienceDuration(0)).toBe('0 s');
  });
});
