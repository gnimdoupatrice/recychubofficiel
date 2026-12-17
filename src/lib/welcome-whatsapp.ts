import { normalizePhone } from './auth';
export type WelcomeAccount = { full_name: string; phone: string; role: string; quartier: string };
export function welcomeMessage(account: WelcomeAccount, appUrl: string) {
  const hello = `Bonjour${account.full_name.trim() ? ` ${account.full_name.trim()}` : ''} ! Bienvenue sur RecycHub Togo 🌱`;
  const steps = account.role.includes('company')
    ? 'Avec RecycHub, trouvez des déchets à collecter et gardez le lien avec vos clients habituels.\n\n1️⃣ Publiez vos tarifs dans « Mes prix ».\n2️⃣ Consultez les déchets disponibles dans « Mes tournées ».\n3️⃣ Créez une tournée, ajoutez des ménages puis organisez votre collecte.\n\nVos clients habituels pourront sélectionner votre entreprise lors de leur déclaration : leurs déchets vous seront réservés.\n\nVoulez-vous un coup de main pour publier vos premiers tarifs ?'
    : `Vos déchets recyclables peuvent avoir une seconde vie${account.quartier.trim() ? ` à ${account.quartier.trim()}` : ' à Kara'} !\n\n1️⃣ Rassemblez vos matières recyclables.\n2️⃣ Dans « Déclarer », choisissez vendre ou donner, ajoutez une photo et indiquez le poids estimé et le quartier. Si vous connaissez déjà une entreprise, sélectionnez-la ; sinon, laissez « Premier collecteur disponible ».\n3️⃣ Un collecteur organise son passage. En cas de vente, le montant dépend du poids réellement pesé et du tarif appliqué ; un don est collecté gratuitement.\n\nVous avez déjà des bouteilles, des bidons ou du métal à faire collecter ? Nous pouvons vous guider pour votre première déclaration.`;
  return `${hello}\n\n${steps}\n\nOuvrir l’application : ${appUrl}`;
}
export function welcomeLink(phone: string, message: string) {
  const number = normalizePhone(phone);
  return /^228\d{8}$/.test(number) && message.trim() ? `whatsapp://send?phone=${number}&text=${encodeURIComponent(message)}` : null;
}
export function welcomeWebLink(phone: string, message: string) {
  const number = normalizePhone(phone);
  return welcomeLink(phone, message) ? `https://wa.me/${number}?text=${encodeURIComponent(message)}` : null;
}
