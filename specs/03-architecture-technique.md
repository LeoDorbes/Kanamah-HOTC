# Architecture technique recommandée

Statut : recommandation mise à jour le 11 décembre 2026. La carte 2D sur grille, les combats rétro sans grille et le personnage individuel sont confirmés. La progression et l'acquisition de compétences sont hors V1. La cible est de 64 joueurs dans une même partie, avec un maximum de 6 par combat. Chaque combat possède son chronomètre et une épée sur la carte pour les renforts proches. Les joueurs interceptent les monstres qui avancent vers le Heart of the City. Un personnage mort réapparaît à la base après un délai croissant. La stack demeure une recommandation ; la capacité n'est pas encore mesurée.

## Stack proposée

| Besoin | Choix | Pourquoi |
| --- | --- | --- |
| Langage | TypeScript côté navigateur, serveur et règles. | Partage des contrats réseau et d'un seul langage de travail. |
| Affichage du jeu | Phaser, branche stable 4.x. | Moteur pour la scène 2D, les entrées, les sprites et les animations. |
| Menus et interface | React et CSS, autour du canvas Phaser. | Adapté aux formulaires, au lobby et aux panneaux d'information. |
| Développement et compilation du client | Vite. | Dispose notamment d'un modèle React + TypeScript. |
| Serveur de partie | Node.js en version LTS maintenue et Colyseus. | Rooms, matchmaking, synchronisation d'état et reconnexion. |
| Transport de partie | WebSocket, sécurisé en WSS en production. | Connexion persistante pour les ordres, confirmations et changements d'état. |
| Données durables | PostgreSQL, lorsque les comptes, résultats ou sauvegardes deviennent nécessaires. | Stockage structuré distinct de l'état vivant des parties. |
| Organisation | Un dépôt avec npm workspaces. | Sépare client, serveur et règles sans multiplier les dépôts. |
| Validation future | Tests unitaires des règles, tests réseau avec plusieurs clients et quelques parcours navigateur. | Vérifie surtout les résolutions et la cohérence multijoueur. |

Phaser indique actuellement la version 4.3.0 sur sa [page de téléchargement](https://phaser.io/download/). Vite propose un modèle `react-ts` dans son [guide de démarrage](https://vite.dev/guide/). Au démarrage de l'implémentation, vérifier la compatibilité des dépendances, fixer les versions exactes dans le lockfile et choisir une LTS Node.js supportée par l'ensemble.

React gère l'interface et Phaser la scène ; chaque élément visuel doit avoir un seul responsable. React n'a pas à recréer les sprites ou à suivre chaque image d'animation. Si l'interface du premier essai reste très petite, du HTML/CSS simple peut remplacer React sans changer le serveur ni les règles.

## Pourquoi Colyseus

Colyseus est conçu pour des serveurs de jeu autoritaires et fournit la synchronisation, les rooms et le matchmaking. Cela correspond aux besoins du pitch et réduit la quantité de protocole multijoueur à écrire. Voir [la présentation officielle](https://docs.colyseus.io/).

Proposition pour le prototype : une room représente la partie commune, avec ses participants, sa colonie, sa carte, ses personnages et une collection de combats. Cette même room passe du lobby à la partie. Chaque combat possède son identifiant, son épée sur la carte, jusqu'à 6 joueurs, sa phase, son numéro de tour et son échéance indépendante ; il ne constitue pas un nouveau lobby. Son interface permet de sélectionner une action et une cible, sans grille de combat.

Configurer la capacité de la room à 64 clients, avec un contrôle distinct de 6 places dans chaque combat. La propriété Colyseus `maxClients` concerne la room ; elle ne suffit pas à limiter les sous-combats. Voir [la configuration des rooms](https://docs.colyseus.io/room#configuration-properties). Les réservations de reconnexion et les entrées simultanées doivent respecter les deux capacités.

Conserver d'abord ces combats dans la même room facilite les transferts de personnages et la mise à jour d'une colonie partagée. La résolution d'un combat modifie l'état commun sous le contrôle du même serveur. Un éventuel annuaire public de salons est distinct de la partie elle-même. La [documentation du matchmaking](https://docs.colyseus.io/matchmaker) décrit la sélection et la réservation de places.

La bibliothèque fournit des mécanismes ; les règles de démarrage collectif, de préparation des joueurs, de délai, de droits d'accès et de matchmaking restent à implémenter.

## Responsabilités

```mermaid
flowchart LR
    A[Clients navigateur : React + Phaser] <-->|HTTPS : accès aux salons| B[Node.js + Colyseus]
    A <-->|WSS : commandes et état| B
    B --> C[Règles TypeScript : validation et résolution]
    B -.->|Plus tard : comptes, résultats, sauvegardes| D[(PostgreSQL)]
```

Le navigateur envoie une intention, par exemple « attaquer cette cible dans le combat B au tour 8 » ou « rejoindre ce combat ». Il affiche l'état reçu et joue les animations.

Le serveur identifie le joueur, valide ses droits et son action, décide des dégâts, déplace les monstres, gère le temps et détermine le résultat. Il ne fait jamais confiance à des points de vie, à un coût ou à une position calculés par le navigateur.

Le paquet de règles reste indépendant de Phaser, React et Colyseus : données simples, validation et résolution reproductible avec une graine aléatoire contrôlée. Le serveur seul l'utilise comme autorité ; des fonctions de prévisualisation peuvent être partagées avec le client. Les objets de synchronisation Colyseus sont adaptés séparément. La [synchronisation Colyseus](https://docs.colyseus.io/state) publie les mutations de l'état serveur aux clients.

## Protocole minimal à prévoir

- État de partie : identifiant, version des règles, phase de session, phase de survie et son échéance, participants, carte, Heart of the City, personnages, combats et résultat.
- État de personnage : identité, points de vie, actions disponibles fixes, contexte courant, compteur de morts et éventuelle échéance de réapparition. Aucun état de progression ou de déblocage n'est requis en V1.
- État de combat : identifiant, position de l'épée, participants, phase, numéro de tour, échéance indépendante et résultat local.
- Résumé public d'un combat : position de l'épée, nombre de joueurs sur 6 et disponibilité pour un renfort ; les détails des actions sont destinés aux participants concernés.
- Commandes : identifiant unique, personnage concerné et type d'action ; pour une action de combat, identifiant du combat et numéro de tour obligatoires.
- Réponses : acceptation ou motif de refus, avec référence à la commande.
- Abonnement aux détails de combat : le client annonce que ses écouteurs sont prêts après connexion ou reconnexion ; le serveur lui fournit alors le combat courant, sans dépendre d'un message envoyé avant la fin de la jonction SDK.
- Événements de résolution : combat et tour concernés, actions et effets pour le journal et les animations, dans l'ordre d'initiative arbitraire stable de la V1.

Les types TypeScript ne valident pas les messages reçus à l'exécution : ajouter des schémas de validation et des limites de taille/fréquence. Vérifier l'appartenance à la partie et la propriété de l'unité à chaque commande. Les codes privés doivent être difficiles à deviner et les tentatives de jonction limitées.

L'identifiant de combat, la phase et le numéro de tour permettent de refuser les commandes tardives ou destinées à une autre rencontre. Les identifiants de commande permettent de reconnaître une retransmission sans appliquer deux fois une action. Les participants ne reçoivent que les informations nécessaires au jeu ; aucune information secrète ne doit être placée dans un état visible par tous.

Un changement d'état synchronisé n'est pas un journal complet : plusieurs mutations intermédiaires peuvent être regroupées. Prévoir des événements explicites pour les effets à animer, et un état complet suffisant pour reprendre l'affichage sans rejouer toute l'histoire. Les événements portent le tour et un numéro de séquence pour ignorer les doublons.

## Chronomètre et résolution

Le serveur conserve une échéance par combat, transmissible au client, et mesure les fenêtres de décision avec une horloge monotone. Son ordonnanceur déclenche les clôtures ; chaque commande vérifie également l'échéance de son combat pour qu'un traitement retardé ne prolonge pas le tour. Terminer un tour dans le combat A ne fait pas avancer le combat B et ne bloque pas la carte commune.

La clôture change d'abord la phase du combat concerné, puis exécute sa résolution une seule fois pour le tour. La phase de la partie reste distincte. Éviter les accès réseau ou base de données au milieu de cette section : les décisions sont calculées en mémoire et publiées ensemble. Des tests doivent couvrir l'arrivée simultanée du timer, de la dernière confirmation et d'une demande de renfort.

La cohérence dépend du numéro de tour, des commandes acceptées et de l'ordre de résolution, pas d'une simulation graphique identique sur tous les navigateurs. La fréquence d'affichage est indépendante du rythme des tours. Ni rollback de combat ni physique réseau à haute fréquence ne sont nécessaires au premier prototype.

## Transfert entre carte et combats

Le serveur conserve un personnage unique par joueur, avec ses points de vie, ses actions et son contexte courant : carte, combat ou attente de réapparition. La présence dans un écran de combat ne doit pas créer un second personnage indépendant. Un personnage ne peut pas participer à deux combats en même temps.

Le déclenchement retire de l'affichage de la carte les participants engagés et publie à leur place un marqueur d'épée lié à l'identifiant du combat. Lorsqu'un renfort clique sur ce marqueur, le serveur vérifie la distance à vol d'oiseau et la place disponible avant de le transférer. La fin du combat retire l'épée et restitue les survivants à son emplacement.

Hors combat, le serveur reçoit une direction maintenue au clavier ou une destination précise au clic. Il applique la même vitesse en diagonale et en ligne droite, vérifie les segments contre les obstacles et calcule les détours nécessaires pour les clics et les monstres. Le client interpole les positions reçues. Un personnage engagé cesse de se déplacer sur la carte commune.

L'entrée dans un combat doit réserver la place, vérifier l'éligibilité du personnage et changer son contexte en une opération cohérente. Une demande reçue pendant une résolution est traitée selon la règle d'arrivée qui reste à choisir ; elle ne doit pas insérer une action au milieu d'un calcul déjà commencé. L'échéance d'un tour ne doit pas être prolongée implicitement par l'arrivée d'un allié.

La réservation vérifie aussi la limite de 6 en tenant compte des places déjà retenues. Un refus ne modifie pas le contexte du personnage. Deux demandes pour la dernière place ne doivent jamais conduire à sept joueurs engagés.

Les actions disponibles sont définies par des données fixes pour la V1. Les systèmes d'expérience, de niveau, d'acquisition de compétences et de récompenses de progression sont reportés ; ils ne sont pas requis par le protocole de cette version.

## Hordes et échéances de réapparition

Le serveur fait avancer les monstres libres vers le Heart of the City et valide leur interception. Le transfert d'un monstre dans un combat doit le retirer de la simulation de déplacement sur la carte ; une entité ne doit pas combattre et endommager le bâtiment depuis la carte simultanément. Les dégâts au bâtiment sont calculés côté serveur. Leur cadence et le comportement des monstres après une défaite des joueurs restent à préciser.

Pour chaque mort, le serveur incrémente le compteur total puis calcule le délai `15 × compteur total` secondes : 15, 30, 45 secondes, etc. Cette convention est confirmée dans [les règles](02-parcours-et-regles.md). Le compteur et l'échéance sont enregistrés en une seule transition ; un personnage déjà en attente de réapparition ne peut pas subir une seconde transition de mort pour le même événement.

L'échéance de réapparition est indépendante des tours de combat et n'est pas réinitialisée par un rechargement de page. La reconnexion restitue l'état courant ou la réapparition déjà effectuée. Prévoir le cas où plusieurs personnages réapparaissent au même instant près du bâtiment, et annuler les échéances lorsque la partie se termine.

## Assets fournis

Le dossier `/Graphics` contient notamment 137 images de tilesets, 356 de personnages, 100 de combattants et 51 icônes, ainsi que des animations et des fonds de combat. Les exemples `Tilesets/001-Grassland01.png` et `Characters/001-Fighter01.png` ont été examinés : décors pixel art et planche de personnage avec plusieurs poses et directions.

Utiliser une sélection cohérente de ces images pour le prototype. Lors de l'intégration, relever les dimensions de cases et d'images d'animation, définir les zones praticables séparément du dessin et charger les ressources nécessaires à la scène. Les fichiers `.meta` décrivent un import existant ; ils ne déterminent pas le moteur du jeu navigateur. Aucun asset source n'a été modifié.

## Reconnexion et persistance

Utiliser une identité de session invitée émise ou validée par le serveur et un jeton de reconnexion. Le pseudonyme est un libellé, pas une preuve d'identité. Le code de lobby ne remplace pas le jeton personnel.

Colyseus propose une réservation de place et des flux de reconnexion ; ils doivent être activés et reliés aux règles fonctionnelles. Voir [la documentation de reconnexion](https://docs.colyseus.io/room/reconnection). Prévoir le rechargement de page, le changement de réseau, l'expiration du jeton et le refus d'une deuxième connexion active pour une même place.

Le prototype conserve les parties en mémoire : **la reprise après crash ou redémarrage n'est pas incluse**. PostgreSQL n'est donc pas requis pour tester le jeu avec des invités. Si une reprise durable devient nécessaire, définir des sauvegardes cohérentes comprenant l'état, le tour, les échéances, l'aléatoire et les commandes retenues. Un simple stockage des scores ne restaure pas une partie.

## Hébergement et capacité

Commencer avec un serveur de jeu unique et une seule région proche des joueurs de test. Le client compilé peut être servi en fichiers statiques ; le serveur Colyseus a besoin d'un processus durable et d'un hébergeur acceptant les connexions WebSocket longues. Un déploiement en conteneur est une option simple.

Prévoir HTTPS/WSS, une route de santé et des journaux de partie/tour/erreur. Avant un déploiement de mise à jour, fermer l'entrée aux nouvelles parties et laisser finir les parties actives, ou annoncer clairement leur interruption. Les fonctions HTTP à courte durée de vie ne constituent pas le serveur de partie proposé. Voir [le guide de déploiement](https://docs.colyseus.io/deployment).

Un processus peut héberger plusieurs rooms, mais aucune capacité chiffrée n'est garantie sans mesure. Tester avec le nombre maximal d'entités et plusieurs parties simultanées. Surveiller la durée de résolution, le retard de l'ordonnanceur, la mémoire et le trafic.

### Cible de 64 joueurs dans une même partie

La légèreté du tour par tour est une intention de conception. Les déplacements libres, les monstres, les mises à jour diffusées et le rendu des personnages restent à mesurer. La [FAQ de performance Colyseus](https://docs.colyseus.io/faq#how-many-ccu-can-a-colyseus-server-handle) relie la capacité au coût des calculs, à la mémoire et au trafic ; une limite configurée à 64 ne démontre pas à elle seule une capacité réelle de 64 joueurs actifs.

Propositions pour le prototype :

- Séparer les données communes — colonie, personnages visibles et épées — des états détaillés et événements de chaque combat.
- Réserver les détails d'un combat à ses participants au moyen de vues d'état ou de messages ciblés. Les [StateView Colyseus](https://docs.colyseus.io/state/view) permettent un filtrage par client ; le coût de sérialisation des vues doit également être mesuré.
- Commencer avec des mises à jour réseau de la carte à 10 Hz, réglage proposé à ajuster, et interpoler les déplacements à l'affichage. Le rendu peut rester plus fréquent que le réseau.
- Traiter les actions de combat à la réception et à la clôture du tour ; éviter de simuler en continu une physique ou un déplacement pendant ces affrontements.
- Éviter les recherches de chemin répétées à chaque image et les mises à jour d'interface React pour chaque image d'animation.
- Mettre à l'épreuve le nombre de monstres et de marqueurs ; leur budget maximal reste à choisir avec les règles des hordes.

Une limite de 6 joueurs par combat ne borne pas le nombre de rencontres à 11 : 64 personnages peuvent être chacun dans un combat solo distinct. La stratégie serveur doit gérer cette répartition et un pic de résolutions aux mêmes échéances.

Prévoir un scénario automatisé de 64 clients actifs dans **la même room**, par paliers de 2, 8, 32 et 64, par exemple avec [l'outil de charge Colyseus](https://docs.colyseus.io/tools/loadtest). Simuler déplacements, engagements, actions, renforts, morts, réapparitions et reconnexions ; une simple connexion de clients inactifs ne suffit pas. Relever le matériel, le nombre de monstres, la fréquence réseau, la latence des confirmations, le retard des échéances, le trafic, la mémoire et le processeur. Mesurer séparément le coût du générateur de charge et vérifier aussi le rendu dans un navigateur réel.

Cette validation appartient au prototype visé. Les premiers essais fonctionnels à deux servent à construire le jeu, sans remplacer la validation finale de la cible à 64.

Ajouter plusieurs processus seulement si les mesures le demandent. La [documentation de montée en charge](https://docs.colyseus.io/scalability) prévoit alors Redis pour la coordination et le routage vers le processus propriétaire de la room. Redis ne rend pas automatiquement l'état des parties durable et ne répartit pas une même partie sur plusieurs serveurs.

## Organisation future du code

```text
apps/
  web/                 # React, Phaser, accès réseau
  server/              # Colyseus, sessions, rooms, temps
packages/
  game-core/           # Règles, données et résolution
  protocol/            # Contrats et validation des messages
specs/                 # Référentiel fonctionnel et décisions
```

Cette arborescence est implémentée pour le prototype. Les paramètres partagés, les règles, le serveur et l'interface sont présents ; voir [le guide de lancement](../README.md) et [les paramètres effectifs](05-parametres-v1.md).

## Alternatives et conditions de réexamen

| Option | Quand l'envisager | Arbitrage pour ce projet |
| --- | --- | --- |
| Interface uniquement en HTML/React | Jeu surtout composé de cartes, tableaux et menus. | Plus direct si aucune carte animée n'est nécessaire ; préciser le rendu avant de figer Phaser. |
| Socket.IO avec serveur maison | Besoin de contrôler entièrement les messages et le modèle réseau. | Demande de concevoir davantage de gestion de salons, de synchronisation et de reconnexion ; Colyseus est le premier choix proposé. |
| Moteur 3D ou moteur avec éditeur visuel | La direction artistique ou l'expérience de l'équipe rend la 3D ou un éditeur indispensable. | Refaire alors un prototype d'export navigateur et de chargement avant de confirmer l'outillage. |
| PostgreSQL dès le départ | Comptes ou reprise durable obligatoires pour la première livraison. | Ajouter ce besoin explicitement au périmètre ; il n'est pas établi par le pitch. |

Le choix structurant reste le serveur autoritaire avec des règles séparées du rendu. La carte sur grille et les assets fournis confortent Phaser ; les combats utilisent une interface rétro de choix d'actions et de cibles. La cible de 64 reste à valider sur cette implémentation.

