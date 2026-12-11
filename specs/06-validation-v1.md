# Validation initiale de la V1

Essais effectués le 11 décembre 2026. Le prototype fonctionne localement avec un serveur Colyseus autoritaire et un client React/Phaser. Les résultats décrivent les scénarios exécutés, sans garantie de capacité sur un autre matériel ou hébergement.

## Compilation et tests automatisés

- `npm run build` : vérification TypeScript et compilation du client réussies.
- `npm test` : 16 tests réussis, comprenant l'intégration sur de vraies connexions WebSocket.
- Cas couverts : capacité de partie, départ après chargement commun, limite de 6 et course à la dernière place, proximité, refus d'une action étrangère, échéance de 20 secondes, retransmission, initiative, respawn à 15/30/45 secondes, fin de partie et retour après victoire.
- Une reconnexion manuelle conserve la place et le combat. Une reconnexion automatique est exercée pendant le test de charge.
- Une simulation vérifie aussi la clôture indépendante de 64 combats solos ; le test réseau ci-dessous atteint un autre profil de répartition.

## Parcours navigateur

Deux onglets de navigateur ont été utilisés comme deux joueurs : création du salon, jonction par code, préparation, départ commun et observation de la même colonie. Le déplacement par clic, l'interception, l'écran de combat, le choix d'une frappe, les dégâts et l'évolution des PV ont été vérifiés. La destruction du Heart of the City produit un résultat collectif et permet de revenir à l'accueil.

L'essai visuel du combat a porté sur un joueur engagé pendant que l'autre restait sur la carte. La capacité de six et la cohérence des règles à six sont vérifiées par les tests automatisés et la charge ; un essai humain complet à six reste utile pour l'ergonomie et la coordination.

## Charge réseau locale à 64 joueurs

Commande : `npm run test:load`. Le générateur et le serveur utilisent des processus distincts sur le même ordinateur Windows x64, processeur Intel Core i7-12700KF, 20 processeurs logiques. La latence rapportée est un aller-retour applicatif local, et non une mesure sur Internet.

| Mesure | Résultat du scénario de référence |
| --- | --- |
| Clients actifs dans une même partie | 64 |
| Durée du scénario | 60 secondes |
| Soixante-cinquième joueur | Refusé |
| Commandes transmises et réponses reçues | 2 793 / 2 793 |
| Actions de combat | 474 |
| Pic de combats simultanés observé | 19 |
| Taille maximale de groupe observée | 6 joueurs |
| Reconnexions automatiques réussies | 1 après coupure volontaire |
| Latence médiane de réponse | 6,97 ms |
| Latence de réponse au 95e percentile | 12,08 ms |
| Latence de réponse maximale | 16,80 ms |
| État final | Partie encore active, vague 2, bâtiment à 435 / 500 PV |
| Erreurs réseau remontées au scénario | Aucune |

304 commandes ont été refusées par les règles de façon contrôlée : 265 tentatives de renfort dans un combat devenu complet, 13 personnages déjà occupés, 11 déplacements refusés après entrée en combat, 11 demandes pendant une résolution et 4 combats terminés entre la lecture de la carte et la commande. Ces refus illustrent les courses entre clients et ne correspondent pas à des dépassements des capacités.

Le rapport JSON brut est généré dans `artifacts/loadtest.json`, dossier de résultats ignoré par Git. Une première exécution, où les bots confirmaient immédiatement seuls, avait surtout exercé les combats solos ; le scénario de référence laisse une courte fenêtre de regroupement pour atteindre des combats de six.

## Vérifications restant à faire

Un essai prolongé avec des humains, des latences et pertes réseau variées, plusieurs parties simultanées et le matériel d'hébergement cible reste nécessaire. L'équilibre des hordes, la durée de partie, la lisibilité d'une carte très peuplée et les petits écrans doivent être ajustés à partir de ces essais. Le test de charge utilise des clients sans rendu ; il ne valide pas 64 navigateurs graphiques simultanés sur une seule machine.

Les données sont en mémoire ; un redémarrage du serveur interrompt les parties, conformément au périmètre du prototype.
