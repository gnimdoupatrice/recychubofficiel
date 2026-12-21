import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { AudiencePulse } from '@/lib/visitor-audience';
const state = vi.hoisted(() => ({ path: '/', record: vi.fn(async (_pulse: AudiencePulse) => true) }));
vi.mock('@tanstack/react-router', () => ({ useLocation: () => state.path }));
vi.mock('@/lib/visitor-audience', () => ({ recordAudience: state.record }));
vi.mock('@/lib/analytics', async importOriginal => ({ ...await importOriginal<typeof import('@/lib/analytics')>(), canTrackAnalytics: () => true }));
vi.mock('@/integrations/supabase/client', () => ({ supabase: { auth: { onAuthStateChange: () => ({ data: { subscription: { unsubscribe: vi.fn() } } }) } } }));
import { AnalyticsConsent } from '@/components/AnalyticsConsent';
import { CONSENT_KEY } from '@/lib/analytics';
beforeEach(() => { localStorage.clear(); state.path = '/'; state.record.mockClear(); vi.useFakeTimers(); vi.spyOn(document,'hasFocus').mockReturnValue(true); vi.spyOn(document,'visibilityState','get').mockReturnValue('visible'); });
afterEach(() => { cleanup(); vi.restoreAllMocks(); vi.useRealTimers(); });
it('never sends before consent or after refusal and withdrawal', () => {
  render(<AnalyticsConsent />); expect(state.record).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole('button', { name: 'Refuser' }));
  expect(state.record).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole('button', { name: 'Préférences de confidentialité' }));
  fireEvent.click(screen.getByRole('button', { name: 'Accepter' }));
  expect(state.record).toHaveBeenCalledTimes(1);
  fireEvent.click(screen.getByRole('button', { name: 'Préférences de confidentialité' }));
  fireEvent.click(screen.getByRole('button', { name: 'Refuser' }));
  const count = state.record.mock.calls.length; vi.advanceTimersByTime(30_000); expect(state.record).toHaveBeenCalledTimes(count);
});
it('keeps a single visit across route changes, with separate page IDs and no private parameters', () => {
  localStorage.setItem(CONSENT_KEY,'accepted'); const result = render(<AnalyticsConsent />);
  const first = state.record.mock.calls[0]?.[0];
  state.path = '/tournees/private-id'; result.rerender(<AnalyticsConsent />);
  const last = state.record.mock.calls.at(-1)?.[0];
  expect(last?._visit).toBe(first?._visit); expect(last?._view).not.toBe(first?._view); expect(last?._path).toBe('/tournees/:id');
});
it('does not send periodic heartbeats when hidden or unfocused', () => {
  localStorage.setItem(CONSENT_KEY,'accepted'); render(<AnalyticsConsent />);
  state.record.mockClear(); vi.spyOn(document,'visibilityState','get').mockReturnValue('hidden');
  vi.advanceTimersByTime(30_000); expect(state.record).not.toHaveBeenCalled();
  vi.spyOn(document,'visibilityState','get').mockReturnValue('visible'); vi.spyOn(document,'hasFocus').mockReturnValue(false);
  vi.advanceTimersByTime(30_000); expect(state.record).not.toHaveBeenCalled();
});
