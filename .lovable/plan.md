# Supervision des gisements en attente

## Objectif
Donner à l’administrateur une vue claire des ventes et dons encore sans collecteur, afin de cibler les relances et d’organiser la prise en charge. RecycHub reste un agrégateur : il ne devient pas l’acheteur des matières.

## Changements proposés
1. **Un onglet « À prendre en charge » dans l’administration.** Regrouper les déclarations encore en attente par quartier, avec nombre de déclarations, poids estimé, matières et répartition ventes/dons. Aucun changement pour les comptes entreprise existants.
2. **Des alertes de délai.** Proposer un premier seuil à **48 heures**, puis une priorité renforcée à **7 jours**, calculés depuis la création de la déclaration. Ce sont des seuils de suivi, pas des délais de collecte garantis ; aucune annulation automatique.
3. **Une liste priorisée.** Afficher les déclarations les plus anciennes d’abord, avec filtres quartier, matière, vente/don et niveau de retard. Un quartier inconnu reste visible sous « Non renseigné ».
4. **Coordination avec les collecteurs.** Afficher les tournées prévues dans la zone et permettre de préparer une relance WhatsApp au collecteur choisi. Le message contient uniquement quartier, matières et poids estimé : aucune adresse ou coordonnée de ménage. Le collecteur conserve l’acceptation via le parcours existant ; aucune affectation forcée.
5. **Des états fiables.** Afficher clairement les chargements, erreurs, absence de déclarations et absence de tournée correspondante. Ouvrir WhatsApp ne sera jamais présenté comme une collecte acceptée ou un message envoyé.

## Pourquoi cette priorité
Les ventes et dons oubliés peuvent faire perdre la confiance des ménages. Le regroupement par quartier aide à concentrer les collectes sans créer de faux engagements ni modifier les rôles récemment ajoutés.

## Mobile First et Offline First
- Synthèse compacte, filtres accessibles et liste verticale sur téléphone ; aucun tableau large imposant un défilement latéral.
- Consultation des données déjà mises en cache possible hors connexion, avec leur date de dernière actualisation.
- Les alertes issues du cache seront indiquées comme non actualisées. Aucune action de coordination ne sera confirmée hors connexion.

## Détails techniques
- Réutiliser les lectures administrateur sécurisées existantes pour les déclarations et tournées, après vérification de leur exhaustivité.
- Isoler et tester les calculs des seuils, l’exclusion des déclarations déjà acceptées et la séparation ventes/dons.
- Ne pas modifier les règles d’accès aux données personnelles ou les transitions d’affectation existantes.
- Si une évolution SQL est indispensable pour une lecture complète, livrer le script à exécuter manuellement sur votre base externe ; aucune exécution directe de ma part.

## Vérification et limites
- Tester les seuils exacts de 48 heures et 7 jours, les filtres et les totaux.
- Vérifier l’affichage sur téléphone et ordinateur ainsi que le parcours connecté administrateur si une session de test est disponible.
- Cette étape inclut des alertes dans l’administration, pas de notifications automatiques, ni d’envoi automatique WhatsApp, ni de pénalités.