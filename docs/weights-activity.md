# Rectification de pesée et bilan interne

La base externe reste gérée par le propriétaire. Aucun SQL n’a été exécuté à distance.

## Activation manuelle
1. Le script `db/admin-account-status.sql` doit être actif (fonction `account_is_active`).
2. Exécuter `db/weight-correction.sql` pour permettre les corrections et leur historique privé.
3. Exécuter `db/admin-registration-overview.sql` si non activé, puis `db/admin-activity-overview.sql`.

## Règles
- Seule l’entreprise propriétaire peut rectifier un arrêt collecté d’une tournée en cours.
- Poids réel positif, prix non négatif, motif de 3 à 300 caractères. Un don reste à zéro.
- L’estimation initiale et la date de collecte ne sont pas modifiées ; ancien/nouveau poids et prix sont archivés.
- Les répétitions de la même demande sont idempotentes. Une pesée modifiée ailleurs est rejetée pour éviter l’écrasement.
- Une correction hors connexion reste « en attente » jusqu’à confirmation. La tournée doit rester ouverte. Un refus de synchronisation conserve l’action ; il faut traiter la cause sur le serveur avant un nouvel essai. Pas de succès fictif.
- Le bilan couvre 7, 30 ou 90 jours UTC. Il compte les comptes créés et les déclarations créées pendant la période, avec leur état actuel. Il ne mesure ni visiteurs ni conversions.
- Montants : poids réel × prix, dons exclus ; cela ne constitue pas une preuve de paiement.

## Recette réelle après activation
Rectifier 15 kg en 12 kg et vérifier le montant à 100 F/kg (1 200 F), l’estimation inchangée, et le reçu du ménage. Vérifier le refus depuis une autre entreprise, après clôture et sur une pesée obsolète. Tester une reconnexion avant et après clôture. Comparer les agrégats avec les lignes de la période. Les tests locaux n’attestent pas l’activation réelle.
