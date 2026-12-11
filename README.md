# Heart of the City — prototype coopératif

Jeu de survie sur navigateur : une colonie commune, jusqu'à 64 joueurs par partie et des combats rétro limités à 6 joueurs. Les monstres marchent vers le Heart of the City ; les joueurs les interceptent et peuvent rejoindre un allié en cliquant sur l'épée de son combat.

## Lancement local

Prérequis : Node.js 24 ou supérieur et npm.

```powershell
npm install
npm run dev
```

Ouvrir [le jeu](http://127.0.0.1:5173). Le serveur de partie utilise le port 2567. Pour essayer à plusieurs, chaque joueur ouvre le jeu, choisit un nom et rejoint le code du même salon. Chaque participant se déclare prêt, puis l'organisateur démarre. Le départ solo est autorisé pour tester.

Sur un réseau local, utiliser l'adresse réseau affichée par Vite, avec les ports 5173 et 2567 accessibles depuis les machines participantes. `VITE_GAME_SERVER` permet de définir explicitement l'URL du serveur Colyseus. Aucun service externe ni compte n'est nécessaire.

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
| `npm test` | Tests des règles et intégration multijoueur avec un serveur éphémère. |
| `npm run typecheck` | Vérification TypeScript. |
| `npm run build` | Vérification TypeScript et compilation du client dans `apps/web/dist`. |
| `npm start` | Serveur Colyseus ; sert aussi le client compilé sur le port 2567. |
| `npm run test:load` | 64 clients simulés contre le serveur démarré, pendant la préparation puis 90 secondes de jeu. Produit `artifacts/loadtest.json`. |

Pour modifier le test de charge, définir `LOAD_URL`, `LOAD_CLIENTS` et `LOAD_SECONDS`. Le générateur et le serveur doivent être des processus distincts ; les résultats locaux ne remplacent pas une mesure sur l'hébergement final.

## Organisation

- `apps/web` : interface React, carte Phaser, connexion Colyseus.
- `apps/server` : rooms, validation, synchronisation et reconnexion.
- `packages/game-core` : règles et simulation indépendantes du rendu.
- `packages/protocol` : contrats, validation et constantes partagées.
- `Graphics` : assets fournis, utilisés directement sans modification.
- [specs](specs/README.md) : référentiel fonctionnel, périmètre et paramètres de la V1.

Les parties sont en mémoire : un arrêt du serveur les interrompt. La progression, l'acquisition de compétences, la construction et les améliorations sont hors de cette V1. Le nom affiché reprend celui de l'objectif central comme titre de travail.
