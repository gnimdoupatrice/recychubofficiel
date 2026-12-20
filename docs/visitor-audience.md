# Audience autonome sans Google

Le propriétaire garde la gestion de la base externe. Aucun script n’est exécuté à distance.

## Activation
1. `db/admin-account-status.sql` doit être actif (contrôle des comptes).
2. Exécuter `db/visitor-audience.sql` dans la base externe existante. Le script peut être rejoué.
3. Publier l’application. L’aperçu, localhost et les comptes administrateurs ne sont pas comptés.
4. Ouvrir le site publié en tant que visiteur, accepter le suivi, parcourir deux pages et rester au premier plan.
5. Consulter Administration → Audience → Fréquentation du site. Tester aussi un compte ménage connecté.

## Mesures
- Visites : identifiant aléatoire en mémoire uniquement, renouvelé à chaque chargement complet et après un refus. Pas de reconnaissance des visiteurs revenants. Ne pas nommer ce chiffre « personnes uniques ».
- Pages : routes autorisées seulement. Aucun paramètre de recherche, identifiant de tournée, nom, téléphone ou contenu de formulaire.
- Temps : temps visible et au premier plan, envoyé au maximum toutes les 15 secondes et lors des changements de page/visibilité. Valeur cumulée par page, donc les réessais ne la doublent pas. La fermeture brutale, le réseau ou le navigateur peuvent perdre le dernier segment. Plafond serveur égal au temps écoulé ; durée maximale d’une page : 24 heures.
- Comptes connectés : comptes authentifiés ayant un signal accepté pendant la période, dédupliqués avec une clé pseudonymisée calculée côté SQL. Ce n’est ni le nombre d’inscriptions, ni le nombre de tentatives de connexion. Aucun identifiant de compte n’est renvoyé à l’administration.
- Actifs récemment : dernier signal dans les 60 dernières secondes. Pas une garantie de présence en direct.
- Origine : domaine référent seulement. WhatsApp et les navigateurs peuvent ne pas le transmettre ; classé accès direct/inconnu.
- Format : largeur de l’écran, pas un modèle d’appareil identifié.

## Confidentialité, coût et limites
Le suivi propre à RecycHub ne démarre qu’après un consentement distinct de l’ancien choix Google. Le refus arrête les envois, sans bloquer l’accès. Aucun script Google Analytics n’est chargé. Le choix est gardé localement ; les mesures sont stockées dans la base externe du propriétaire. Les tables n’ont aucun accès direct pour les visiteurs ou les comptes ordinaires ; seule la fonction d’agrégation est accessible aux administrateurs actifs. Les règles applicables dépendent des pays des visiteurs et doivent être vérifiées avec une personne qualifiée.

Le RPC d’écriture est public et ne retourne aucune donnée privée. Ses UUID servent de capacités d’écriture ; les champs et les durées sont validés. Cela ne prouve pas qu’un appel provient d’une personne : des robots peuvent fabriquer des visites. Aucun système anti-fraude ou limite de trafic externe n’a été ajouté. Une page active génère jusqu’à quatre mises à jour par minute : surveiller le volume et les coûts de la base.

Le suivi intégré par l’hébergeur Lovable est distinct de ce suivi. Ce changement ne modifie pas les réglages de fréquentation de l’hébergeur.

## Conservation manuelle
Le bilan porte au maximum sur 90 jours UTC. Pour supprimer les mesures plus anciennes, le propriétaire peut planifier ou exécuter régulièrement :

```sql
delete from public.site_visit_views where created_at < now() - interval '90 days';
delete from public.site_connected_days where day < (now() at time zone 'UTC')::date - 89;
```

## Recette
Sans consentement ou après refus : aucun appel `record_site_visit`. Une visite avec deux pages : une visite, deux vues. Une page masquée : aucun temps ajouté et aucun signal périodique. Deux signaux identiques : pas de double comptage. Un même compte sur plusieurs visites : un compte distinct. Une personne non connectée : aucune clé de compte. Compte suspendu/admin : aucune mesure. Un compte ordinaire ne peut ni lire les tables ni appeler le bilan. Les mesures hors période sont exclues. Les tests locaux ne confirment pas l’activation réelle.