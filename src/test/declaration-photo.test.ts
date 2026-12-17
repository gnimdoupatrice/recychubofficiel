import { describe, expect, it } from 'vitest';
import { photoDimensions, validatePhoto, PHOTO_LIMIT } from '@/lib/declaration-photo';
import { welcomeLink, welcomeWebLink, welcomeMessage } from '@/lib/welcome-whatsapp';
describe('photo obligatoire et légère', () => {
  it('réduit le grand côté à 1200 sans agrandir', () => {
    expect(photoDimensions(4000,3000)).toEqual({ width: 1200, height: 900 });
    expect(photoDimensions(3000,4000)).toEqual({ width: 900, height: 1200 });
    expect(photoDimensions(600,450)).toEqual({ width: 600, height: 450 });
  });
  it('refuse un fichier non photo et vide', () => {
    expect(() => validatePhoto(new Blob(['data'], { type: 'application/pdf' }))).toThrow();
    expect(() => validatePhoto(new Blob([], { type: 'image/jpeg' }))).toThrow();
    expect(() => validatePhoto(new Blob(['image'], { type: 'image/jpeg' }))).not.toThrow();
    expect(PHOTO_LIMIT).toBe(204800);
  });
});
describe('accueil WhatsApp manuel', () => {
  it('normalise un numéro local et encode le texte sans envoi', () => {
    const link = welcomeLink('90 12 34 56','Bonjour !');
    expect(link).toBe('whatsapp://send?phone=22890123456&text=Bonjour%20!');
    expect(welcomeWebLink('90 12 34 56', 'Bonjour !')).toBe('https://wa.me/22890123456?text=Bonjour%20!');
    expect(welcomeLink('anonymized-123','Bonjour')).toBeNull();
  });
  it('explique le parcours de chaque rôle sans promettre un paiement fixe', () => {
    const account = { full_name: 'Ada', phone: '90123456', quartier: 'Tomdè', role: 'household' };
    const household = welcomeMessage(account,'https://example.com');
    expect(household).toContain('poids réellement pesé');
    expect(household).toContain('Tomdè');
    expect(welcomeMessage({ ...account, role: 'company' },'https://example.com')).toContain('leurs déchets vous seront réservés');
  });
});
