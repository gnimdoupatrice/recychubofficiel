# Audience RecycHub : activation

## Google Analytics
- La connexion Google Analytics fournit `VITE_LOVABLE_CONNECTOR_GOOGLE_ANALYTICS_API_KEY`, l’identifiant public de mesure. Ne copiez aucune clé privée dans une variable `VITE_`.
- Pour un déploiement externe, renseigner cette variable publique chez l’hébergeur puis redéployer. Ne pas exporter les secrets de connexion.
- La collecte démarre uniquement après acceptation sur le site publié, jamais dans la prévisualisation Lovable, en local ou dans une fenêtre intégrée.
- Le refus et le retrait restent possibles via « Préférences de confidentialité ». Le refus n’empêche aucun parcours métier.
- Dans le flux GA4, conserver la mesure améliorée des changements de page basée sur l’historique du navigateur. Aucun événement `page_view` manuel n’est ajouté, afin d’éviter les doublons.
- Désactiver dans GA4 la collecte des interactions de formulaires et toute collecte de données fournies par les utilisateurs. Ne jamais configurer téléphone, nom, adresse, identifiant de compte ou mots de passe comme dimensions.
- Les résultats ne sont pas exhaustifs : refus, bloqueurs et perte de réseau diminuent la collecte. Le temps d’engagement GA4 n’est pas une chronométrie exacte.

## Looker Studio dans l’administration
1. Créer un rapport Looker Studio utilisant la propriété GA4. Inclure utilisateurs actifs, sessions, pages vues, durée d’engagement moyenne et évolution quotidienne, avec un filtre de période.
2. Restreindre le partage du rapport aux comptes Google autorisés. Ne pas choisir « Tous les utilisateurs disposant du lien ». La protection de `/admin` ne protège pas un rapport rendu public chez Google.
3. Activer l’intégration depuis « Fichier → Intégrer le rapport » et récupérer uniquement l’adresse `https://lookerstudio.google.com/embed/reporting/…` dans le code proposé.
4. Définir `VITE_LOOKER_STUDIO_EMBED_URL` avec cette adresse, puis redéployer. Cette adresse est publique dans le code, mais Google doit toujours vérifier l’accès au rapport.
5. Ouvrir l’onglet Audience avec un compte administrateur et un compte Google autorisé. Si le navigateur bloque la connexion Google dans la fenêtre intégrée, utiliser « Ouvrir dans Google ».

Sans rapport configuré, l’onglet affiche un état explicite sans chiffres fictifs. Hors connexion, il n’essaie pas d’afficher des statistiques actualisées. Aucun SQL supplémentaire ni accès administrateur à la base n’est nécessaire pour GA4/Looker Studio.