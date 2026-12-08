# Fréquentation et temps actif — RecycHub

## Objectif
Compléter l’onglet Inscriptions par une vraie mesure de fréquentation, consultable dans l’administration et utilisable avec votre hébergement Vercel et votre base externe, sans activer Lovable Cloud.

## Ce qui sera ajouté
1. **Un onglet Audience**, séparé des inscriptions : visites suivies, pages consultées, temps actif total et moyen par visite, évolution quotidienne sur 7, 30 et 90 jours.
2. **Une distinction entre visites sans connexion et visites avec connexion**, sans enregistrer le numéro, le nom ou l’identifiant du compte. Une visite qui se connecte ne sera pas comptée comme deux visites.
3. **Les visites ayant abouti à une inscription réussie**, comptées une seule fois. Leur proportion utilisera exclusivement les visites effectivement suivies comme dénominateur ; elle ne divisera jamais toutes les inscriptions de la base par un nombre partiel de visites.
4. **Un choix de consentement discret**, acceptation ou refus, révocable. Aucun suivi avant accord ; refus sans effet sur la connexion, la déclaration ou la collecte.
5. **Des états explicites** : mesure non activée, aucun résultat, erreur, dernière actualisation et consultation hors connexion. Pas de chiffres fictifs.

## Pourquoi cette solution
Les mesures intégrées à Lovable ne fournissent pas actuellement un accès sécurisé exploitable depuis votre administration sur Vercel. Une mesure directe évite cette dépendance et garde les résultats dans votre base existante. Elle demande néanmoins un nouveau SQL et entraîne des écritures supplémentaires, limitées par regroupement des envois.

## Définitions et limites
- Une visite est une session de navigation temporaire, pas une personne unique. Aucun rapprochement entre appareils ni suivi durable d’une personne.
- Proposition : clôturer une visite après 30 minutes d’inactivité ; utiliser un identifiant aléatoire temporaire, sans lien avec un compte.
- Le temps actif compte seulement lorsque la page est visible et que l’activité est récente ; arrêter le compteur après 60 secondes sans interaction. Un onglet laissé ouvert ne doit pas gonfler les chiffres.
- Refus du suivi, bloqueurs, fermeture brutale du navigateur et perte de réseau peuvent réduire la mesure. Les chiffres seront présentés comme des visites suivies, jamais comme une mesure exhaustive des personnes.
- Aucun historique antérieur à l’activation ne pourra être reconstitué.
- Proposition de conservation : détails temporaires 30 jours, agrégats quotidiens 90 jours, avec purge planifiée.

## Mobile First et Offline First
- Synthèse compacte et listes lisibles sur téléphone, sans tableau large imposé.
- Envois regroupés et limités pour réduire consommation de données et batterie.
- Le suivi ne bloque jamais une action métier. Hors connexion, il s’arrête sans remplir la file d’envoi des déclarations ; certaines visites ne seront donc pas mesurées.
- L’administrateur peut consulter les derniers résultats disponibles hors connexion, avec indication qu’ils ne sont pas actualisés.

## Sécurité et détails techniques
- Fournir un script SQL séparé à exécuter manuellement sur votre base externe ; ne pas modifier les comptes, les tarifs ou les règles de collecte existantes.
- Conserver les lectures derrière une fonction SQL vérifiant le rôle administrateur ; aucune lecture publique des résultats ou des sessions.
- Collecter uniquement des catégories de pages autorisées, pas les adresses complètes, paramètres d’URL, identifiants de tournée, coordonnées ou contenus saisis.
- Créer un point d’entrée serveur pour des envois groupés : origine autorisée, schéma strict, taille et fréquence limitées, session temporaire signée et déduplication. Une origine autorisée seule ne constitue pas une authentification.
- Refuser les écritures directes anonymes dans les tables. Garder toute clé privée exclusivement côté serveur, dans les paramètres de secrets ; une configuration serveur sera nécessaire sur Vercel.
- Limiter les abus par des quotas persistants et des bornes sur les durées ; une mesure envoyée par un navigateur reste falsifiable et ne doit jamais servir à des décisions financières ou des sanctions.
- Exclure la prévisualisation et les essais automatisés du suivi de production.

## Validation et activation
Tester le refus et la révocation du consentement, le comptage unique d’une visite, le passage à la connexion, l’inscription réussie sans doublon, l’arrêt du temps en arrière-plan et après inactivité, les accès non administrateurs et les limites d’envoi.

Vérifier l’affichage sur téléphone et ordinateur, puis une visite consentie jusqu’à sa lecture dans l’administration. Cette dernière vérification nécessite votre SQL activé, les paramètres serveur et une session administrateur utilisable ; elle ne sera pas annoncée réussie avant cet essai réel.

## Périmètre
Cette étape concerne uniquement la fréquentation et son affichage administrateur. Les modules de suspension, rôles, annulations et suivi des gisements déjà préparés restent en attente de leur activation externe ; aucun simulateur, refonte d’accueil ou autre fonctionnalité n’est ajouté.