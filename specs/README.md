# Référentiel du jeu de survie coopératif

Ce dossier décrit le concept, les règles du prototype et les prochaines fonctionnalités. Commencer par le [périmètre fonctionnel](07-perimetre-fonctionnel.md) pour retrouver ce qui est jouable et par le [backlog des epics](08-backlog-epics.md) pour cadrer la suite. Le jeu se lance localement selon [le guide du projet](../README.md).

## Documents

| Document | Contenu |
| --- | --- |
| [01 — Vision](01-vision.md) | Pitch, intention, éléments confirmés et hypothèses de départ. |
| [02 — Parcours et règles](02-parcours-et-regles.md) | Lobby, carte commune, combats séparés, renforts, hordes, mort et réapparition. |
| [03 — Architecture technique](03-architecture-technique.md) | Stack conseillée, responsabilités, réseau, hébergement et alternatives. |
| [04 — MVP et décisions ouvertes](04-mvp-et-decisions-ouvertes.md) | Première version jouable, critères de réussite et questions à trancher. |
| [05 — Paramètres V1](05-parametres-v1.md) | Règles confirmées et valeurs de réglage réellement utilisées par le prototype. |
| [06 — Validation V1](06-validation-v1.md) | Tests effectués, mesure locale à 64 clients et limites de vérification. |
| [07 — Périmètre fonctionnel](07-perimetre-fonctionnel.md) | Vue d’ensemble du jeu actuel et des évolutions prévues par domaine. |
| [08 — Backlog des epics](08-backlog-epics.md) | Fonctionnalités à construire, questions de conception, statuts et modèle de fiche. |
| [09 — Classes, statistiques et progression](09-classes-statistiques-et-progression.md) | Choix de classe, effets des statistiques et de l’équipement, expérience, arbres et montée en puissance des monstres. |
| [10 — Génération de carte par chunks](10-generation-de-carte.md) | Prairie et forêt, jonctions, déplacements et atelier de debug autonome. |

## Statut des informations

- **Confirmé** : exprimé par le porteur du projet dans le pitch initial ou pendant le cadrage.
- **Proposé** : recommandation pour rendre un premier prototype concret ; ne constitue pas une décision validée par le porteur du projet.
- **Ouvert** : choix de conception encore indéterminé.

Les choix confirmés sont recensés dans la vision. La carte commune accueille jusqu’à 64 joueurs et les combats jusqu’à 6, avec des renforts par épée proche. Les monstres avancent vers le Heart of the City et doivent être interceptés. Les tours durent au maximum 20 secondes et les actions suivent l’initiative du profil. Le respawn intervient après 15, 30, 45 secondes selon le nombre de morts. Les réglages jouables se trouvent dans le document 05 et la progression prévue dans le document 09.

Pour faire évoluer le référentiel, modifier le document concerné et indiquer les décisions effectivement validées. Les réglages de prototype doivent rester distincts des éléments confirmés du concept.

## Vocabulaire

| Terme | Sens |
| --- | --- |
| Lobby | Salon dans lequel les joueurs se rassemblent et se préparent avant la partie. |
| Matchmaking | Mécanisme qui affecte des joueurs à un lobby compatible. |
| Partie | Session commune de défense d'une colonie, avec une capacité cible de 64 joueurs simultanés. |
| Combat | Rencontre rétro sans grille, limitée à 6 joueurs, avec son propre chronomètre et une épée sur la carte ; les alliés proches peuvent la rejoindre s'il reste de la place. |
| Tour | Cycle de décisions des participants d'un combat, puis de résolution commune, indépendant du rythme des autres combats. |
| Invasion | Phase de 90 secondes pendant laquelle les monstres apparaissent cinq fois plus vite. |
| Colonie | Zone de départ qui regroupe le Heart of the City et les installations, avec leurs vendeurs à l’extérieur. |
| Heart of the City | Bâtiment central avec des points de vie, cible des monstres et objectif à défendre. |
| Réapparition / respawn | Retour du personnage mort à la base après `15 × numéro de la mort` secondes : 15, 30, 45, etc. |
| Serveur autoritaire | Serveur qui décide de la validité des actions et de l'état réel du jeu. |

