    # Heart of the City — prototype coopératif

Jeu de survie sur navigateur : une colonie commune, jusqu'à 64 joueurs par partie et des combats rétro limités à 6 joueurs. Les monstres marchent vers le Heart of the City ; les joueurs les interceptent et peuvent rejoindre un allié en cliquant sur l'épée de son combat.

## Lancement local

Prérequis : Node.js 24 ou supérieur et npm.

```powershell
npm install
npm run dev
```

Ouvrir [le jeu](http://127.0.0.1:5173). Le serveur de partie utilise le port 2567. Pour essayer à plusieurs, chaque joueur ouvre le jeu, choisit un nom et rejoint le code du même salon. Chaque participant se déclare prêt, puis l'organisateur démarre. Le départ solo est autorisé pour tester.

Pour tester rapidement un combat, ajoute `KANAMAH_DEBUG=1` dans le fichier `.env.local` à la racine, puis lance ou redémarre le serveur avec `npm run dev` ou `npm run dev:server`. Les nouvelles parties ont alors 10 secondes de préparation et un Rampant apparaît près du cœur dès la fin du chargement. `npm start` garde la préparation normale de 90 secondes.

Pour simuler la force des ennemis à un autre moment, ajoute `KANAMAH_DEBUG_START_MINUTE=15`, `30` ou `120` dans ce même fichier. Au chargement, un Rampant et un Spectre du niveau correspondant apparaissent près du cœur. Les joueurs débutent au même niveau, plafonné à 60. Seule la progression des niveaux est avancée. La cadence, les invasions et la durée de survie suivent l’horloge réelle de la partie. Remets `0` pour retrouver le départ de base. Ce réglage est réservé au mode debug local.

Sur un réseau local, utiliser l'adresse réseau affichée par Vite, avec les ports 5173 et 2567 accessibles depuis les machines participantes. `VITE_GAME_SERVER` permet de définir explicitement l'URL du serveur Colyseus. Aucun service externe ni compte n'est nécessaire.

## Atelier de carte

Lancer `npm run dev:map` et ouvrir [l’atelier](http://127.0.0.1:5174) pour explorer le terrain sans démarrer le jeu. La graine définit le monde. La largeur, la hauteur et le chunk de départ définissent la fenêtre affichée. Glisser la carte ou utiliser les flèches pour continuer l’exploration, puis choisir **Retour à la base** pour retrouver la colonie. Les contrôles affichent les régions, les raccords, les collisions et les trajets. Les résultats peuvent être exportés en JSON. [Spécification de la carte](specs/10-generation-de-carte.md)

Dans l’onglet **Biomes**, sélectionne un biome existant ou crée-en un. Choisis une planche source et clique sur **Ajouter à « nom du biome »**. Le bouton **Retirer** supprime l’association dans le biome sélectionné. Une même planche peut servir dans plusieurs biomes. **Enregistrer le JSON** sauvegarde les biomes et les réglages des planches dans [terrain-catalog.json](packages/protocol/src/terrain-catalog.json).

La recherche couvre tous les PNG de `Graphics/Tilesets`. Dans **Paramètres de la planche**, modifie son nom, son type **Sol** ou **Décor**, et l’animation des sols concernés. Clique sur **Appliquer à la planche**, puis **Enregistrer le JSON**. La grille d’aperçu est espacée de 32 px.

L’onglet **Planche** permet de nommer et de catégoriser une découpe, de tracer son cadre sur l’atlas et d’exclure des cases. Les décors peuvent définir un pied, une emprise et une zone de feuillage. Dans **Biomes → Recette de génération**, choisis le sol principal, les variantes, l’eau et les règles de placement. Les recettes Plaine et Forêt sont fournies. Dans la carte organique, **Composition du biome** permet de comparer le sol, les zones et le rendu avec les décors. **Collisions** affiche les obstacles du mode choisi et **Tester le feuillage au clic** place une silhouette de test.

La planche `001-G_Water01.png` fournit les quatre images animées de la rivière actuelle. Le bouton **Rivière et passage** ouvre une carte de 2 × 2 chunks pour observer le franchissement.

**Plaine vierge** ouvre un fond d’herbe. Sélectionner **Peindre l’eau** ou **Peindre la plaine** pour modifier la grille. Les berges se recalculent pendant le trait et l’export JSON inclut les modifications.

Le sélecteur **Rivières organiques / Profil précédent** compare les deux rendus à la même graine et aux mêmes coordonnées. Dans le profil organique, chaque tronçon tire une largeur entre 3 et 15 tuiles, avec des transitions progressives dans les deux orientations. Le profil élargit certaines confluences et distribue environ 40 % des passages sur des ponts et 60 % sur la terre. **Rivière et passage** affiche un tronçon de référence. **Réseau d’eau et passages** repère les bassins et **Fermer les passages pour le test** permet de vérifier les trajets.

Le calque **Biomes et groupes de régions** du profil organique colore la carte par biome et distingue les groupes. Chaque groupe contient de 6 à 24 régions reliées. Clique sur une tuile pour lire le biome et le nombre total de régions du groupe, y compris celles hors de la fenêtre affichée.

## Mettre le prototype en ligne sur Render

Le serveur Node sert le client compilé, les ressources de `Graphics/` et les connexions WebSocket à partir de la même URL. Une instance suffit pour un premier playtest et conserve les parties en mémoire. Aucune base de données ni nom de domaine personnalisé n'est nécessaire. [Services web Render](https://render.com/docs/web-services) · [WebSocket sur Render](https://render.com/docs/websocket)

1. Crée un dépôt GitHub privé et pousse le projet depuis la racine `Kanamah`. Inclus `Graphics/`, `apps/`, `packages/`, les scripts et `package-lock.json`. Le `.gitignore` exclut les dépendances installées et le client déjà compilé, qui sont recréés sur l'hébergeur.
2. Dans le tableau de bord Render, choisis **New → Web Service** et relie ce dépôt. Utilise les réglages ci-dessous.
3. Lance le déploiement. Ouvre l'URL HTTPS fournie par Render et vérifie que `/api/health` renvoie `"ok": true`. Ensuite, crée un salon privé et rejoins-le depuis un deuxième navigateur pour vérifier les connexions WebSocket et le départ de la partie. Partage l'URL et le code du salon aux testeurs.

| Réglage Render | Valeur |
| --- | --- |
| Runtime | Node |
| Root Directory | Laisser vide pour utiliser la racine du dépôt |
| Region | Frankfurt si les testeurs sont en Europe |
| Build Command | `npm ci --include=dev && npm run build` |
| Start Command | `npm start` |
| Environment Variable | `NODE_VERSION=24.x` |
| Health Check Path | `/api/health` |
| Instances | 1 |
| Auto-Deploy | Off pour choisir quand mettre à jour le playtest |

Conserve les dépendances de développement installées par le build. Le démarrage de cette version utilise `tsx`. Render fournit `PORT` et le navigateur utilise automatiquement le domaine du jeu pour joindre le serveur. Laisse `VITE_GAME_SERVER` non renseignée dans ce déploiement. [Version Node sur Render](https://render.com/docs/node-version)

Pour une première session sur invitation, le plan **Free** permet d'essayer le déploiement à moindre coût. Après 15 minutes sans trafic entrant, il se met en veille et la première ouverture peut prendre environ une minute. Ouvre le lien avant d'inviter les joueurs. Un redémarrage ou un redéploiement interrompt les parties en cours, quel que soit le plan. [Limites du plan gratuit](https://render.com/docs/free)

La capacité de 64 joueurs a été testée localement. Vérifie la capacité de l'instance Render avec des tests progressifs si le playtest doit accueillir un grand groupe. [Résultats de la V1](specs/06-validation-v1.md)

## Commandes de développement

| Commande | Fonction |
| --- | --- |
| `npm run dev` | Client Vite et serveur de partie. Le client se recharge lors des modifications ; redémarrer pour les changements du serveur. |
| `npm run dev:server` | Serveur seul avec surveillance des fichiers. |
| `npm run dev:web` | Client seul. |
| `npm run dev:map` | Atelier de génération de carte autonome sur le port 5174. |
| `npm test` | Tests des règles et intégration multijoueur avec un serveur éphémère. |
| `npm run typecheck` | Vérification TypeScript. |
| `npm run build` | Vérification TypeScript et compilation du client dans `apps/web/dist`. |
| `npm start` | Serveur Colyseus ; sert aussi le client compilé sur le port 2567. |
| `npm run test:load` | 64 clients simulés contre le serveur démarré, pendant la préparation puis 90 secondes de jeu. Produit `artifacts/loadtest.json`. |
| `npm run test:map` | Tests du générateur de terrain et des trajets. |

Pour modifier le test de charge, définir `LOAD_URL`, `LOAD_CLIENTS` et `LOAD_SECONDS`. Le générateur et le serveur doivent être des processus distincts ; les résultats locaux ne remplacent pas une mesure sur l'hébergement final.

## Organisation

- `apps/web` : interface React, carte Phaser, connexion Colyseus.
- `apps/server` : rooms, validation, synchronisation et reconnexion.
- `packages/game-core` : règles et simulation indépendantes du rendu.
- `packages/protocol` : contrats, validation et constantes partagées.
- `Graphics` : assets fournis, utilisés directement sans modification.
- [specs](specs/README.md) : référentiel fonctionnel, périmètre et paramètres de la V1.

Les parties sont en mémoire : un arrêt du serveur les interrompt. La progression, l'acquisition de compétences, la construction et les améliorations sont hors de cette V1. Le nom affiché reprend celui de l'objectif central comme titre de travail.
