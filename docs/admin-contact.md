# Messages internes et suppression de compte

## Activation sur le service externe existant

1. Exécuter les scripts existants `admin-account-roles.sql`, puis `admin-account-status.sql`, puis `declaration-photos.sql` (bucket privé préalablement créé).
2. Exécuter `db/admin-contact.sql` pour les messages privés, puis `db/admin-account-delete.sql` pour la suppression.
3. Configurer dans les secrets serveur `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY` et `SUPABASE_SERVICE_ROLE_KEY` du même projet externe. La clé privée ne doit jamais être préfixée `VITE_`, ni envoyée dans une conversation. Elle n’est actuellement pas configurée dans les secrets de ce projet.

Ne pas connecter une nouvelle base : les comptes et collectes sont dans le service existant.

## Comportement

- Depuis Comptes : « Écrire sur le site » affiche l’historique des 100 derniers messages et permet un envoi individuel. Seul un administrateur actif peut envoyer, à un compte actif.
- L’utilisateur trouve ses messages dans l’en-tête de son espace. « Marquer comme lu » enregistre une lecture explicite, uniquement par le destinataire. Les messages sont rafraîchis à l’ouverture de la fenêtre, au retour sur le site et après une action ; pas de notifications hors du site ni de chat bidirectionnel.
- Les messages ne sont pas sauvegardés dans le cache hors connexion. Les autres comptes ne peuvent ni les consulter ni créer de faux accusés de lecture.
- « Supprimer le compte » vérifie l’historique en ligne et exige un motif et le texte `SUPPRIMER`. Aucun administrateur ne peut être supprimé. Un compte possédant une déclaration (y compris annulée ou ciblée) ou une tournée doit être anonymisé plutôt que détruit.
- La préparation désactive irréversiblement le compte avant l’effacement. L’API Auth Admin efface ensuite le compte et déclenche un nettoyage transactionnel des tables publiques. Toute dépendance externe non prévue fait échouer la suppression sans annoncer de succès. Le compte reste désactivé et l’action peut être réessayée. Un audit UUID est conservé sans coordonnées.
- Le script retire seulement les clés étrangères vers Auth des tables publiques d’audit, pour conserver les décisions après effacement. Ne pas réexécuter ensuite un ancien script qui recrée ces dépendances sans revoir l’ensemble.
- Les photos orphelines du bucket `declaration-photos` sont purgées avant l’API Auth. D’autres buckets éventuels doivent être examinés avant une activation réelle ; Auth refusera la suppression si des objets possédés y subsistent.
- WhatsApp : le bouton principal utilise `whatsapp://send`, le lien alternatif ouvre WhatsApp Web. Le navigateur et l’installation de WhatsApp déterminent l’ouverture effective. Aucun envoi automatique ni détection fiable de l’installation depuis le site.

## Recette réelle après activation

Avec un compte test sans historique : envoyer un message, le lire depuis ce compte, constater le statut lu, puis confirmer sa suppression et vérifier le refus de connexion. Vérifier que la suppression d’un compte avec historique est refusée. Tester le lien WhatsApp sur un téléphone avec WhatsApp installé.