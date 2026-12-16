# Activation sur le projet Supabase externe existant

Le projet utilise déjà un client externe. Ne pas connecter une nouvelle base Lovable Cloud pour ces ajouts.

1. Sauvegarder le schéma et vérifier la définition réelle de `public.open_declarations()` :
   `select pg_get_functiondef('public.open_declarations()'::regprocedure);`
   Le script conserve automatiquement l’ordre et les types OUT de la fonction existante. Il s’arrête sans modification si la signature ne contient pas les six champs attendus. Ne jamais supprimer la fonction avec CASCADE.
2. Créer via l’API Storage un bucket `declaration-photos`, **privé**, limité à 204800 octets par fichier, MIME `image/jpeg`. Le script ci-dessous s’exécute localement avec un client administrateur configuré via les variables d’environnement (ne jamais mettre la clé dans le dépôt ou le chat) :

```js
import { createClient } from '@supabase/supabase-js';
const client = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY);
const { error } = await client.storage.createBucket('declaration-photos', {
  public: false, fileSizeLimit: 204800, allowedMimeTypes: ['image/jpeg'],
});
if (error) throw error;
```

3. Exécuter `db/declaration-photos.sql` dans l’éditeur SQL du projet externe. Le script est transactionnel et réexécutable ; aucune ancienne ligne n’est modifiée. Les nouvelles déclarations exigent désormais une photo, y compris depuis un ancien client : prévenir les utilisateurs de mettre à jour l’application et traiter les anciennes déclarations hors connexion avant activation.
4. Tester avec un ménage et deux entreprises : une déclaration ouverte est accessible aux deux, une ciblée à la seule entreprise désignée ; tenter aussi une affectation par l’autre entreprise via l’ancienne RPC. L’identité et l’adresse restent protégées par les politiques existantes.
5. Vérifier les politiques Storage préexistantes, notamment les droits INSERT/UPDATE/DELETE ; les règles du script isolent SELECT et la photo liée ne doit jamais être remplaçable après envoi. Les liens signés expirent après 5 minutes, un lien déjà émis reste utilisable jusqu’à expiration même après suspension. Le dossier reste privé.
6. Tester capture, import, erreur de photo, absence de réseau, retour du réseau, reprise après réponse perdue et changement de compte. Les images hors connexion résident dans IndexedDB, pas dans localStorage ; les métadonnées de la boîte d’envoi restent dans le système existant. Les erreurs gardent la demande en attente.

L’administration propose une relecture du message WhatsApp avant ouverture. Cela ne prouve pas qu’un message a été envoyé. Le lien d’application utilisé est l’URL principale du projet ; publier l’application avant de communiquer ce lien aux utilisateurs.
