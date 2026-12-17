import { describe, expect, it } from 'vitest';
import { validateSiteMessage } from '@/lib/site-messages';
describe('messages internes', () => {
 it('exige un message non vide', () => { expect(validateSiteMessage('  ')).not.toBeNull(); expect(validateSiteMessage('Bonjour')).toBeNull(); });
 it('limite à 2000 caractères', () => { expect(validateSiteMessage('a'.repeat(2000))).toBeNull(); expect(validateSiteMessage('a'.repeat(2001))).not.toBeNull(); });
});