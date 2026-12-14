# Périmètre fonctionnel

Cette page recense les fonctionnalités du jeu, du prototype actuel aux prochaines évolutions. Les règles détaillées du prototype sont décrites dans [Parcours et règles](02-parcours-et-regles.md) et [Paramètres V1](05-parametres-v1.md).

## Prototype jouable

| Domaine | Fonctionnalités |
| --- | --- |
| Accès et regroupement | Jeu par navigateur, pseudonyme, salon privé avec code et partie rapide vers un salon public. Jusqu’à 64 joueurs dans une même partie. |
| Départ commun | Chaque joueur se déclare prêt. L’organisateur lance la partie, qui commence après le chargement collectif. |
| Personnages et exploration | Guerrier, Archer, Mage ou Prêtre au choix dans le lobby. Monde commun 2D généré par chunks, déplacement continu au clavier et au clic, diagonales, obstacles et minimap à découverte progressive. |
| Inventaire et équipement | Sac personnel de 24 cases et huit emplacements sur l’avatar translucide, dont deux pour les anneaux. Fiche objet au clic avec bonus, comparaison et boutons d’équipement. Infobulles pour expliquer les statistiques. Double-clic pour équiper ou remplacer. |
| Phases de survie | 90 secondes de préparation sans combat, puis défense et invasions. Les monstres apparaissent à l’un des quatre points tirés pour la partie, à trois régions du centre et répartis dans les quatre directions cardinales. Leur cadence augmente avec le temps de jeu, varie avec l’effectif connecté et est multipliée par cinq pendant les invasions de 90 secondes. |
| Zone de départ | Place autour du Heart of the City, avec forge, comptoir, Milice, coffre commun et tronçons de muraille. Les installations sont fermées. Chaque vendeur répond par un dialogue d’attente lorsque le joueur est à proximité. |
| Objectif collectif | Les monstres se dirigent vers le Heart of the City. Les défenseurs les interceptent et peuvent réparer le bâtiment à proximité. Sa destruction met fin à la partie. Le bilan affiche la durée de survie. |
| Combats et renforts | Combats rétro au tour par tour, sans grille tactique, jusqu’à six joueurs par rencontre. Une épée remplace les combattants sur la carte et permet aux alliés proches de rejoindre la rencontre. Les autres joueurs continuent de se déplacer librement. Les survivants reprennent leur place sur la carte à la fin de la rencontre. |
| Actions de combat | Un chronomètre indépendant de 20 secondes par tour. Les actions dépendent de la classe et se résolvent selon l’initiative. Les statistiques déterminent les dégâts et les soins. |
| Progression du personnage | XP à la victoire avec bonus d’équipe. Niveaux 1 à 60 par partie, gains de statistiques propres à chaque classe et un point de compétence à chaque niveau gagné. |
| Mort et retour | Réapparition à la base après 15 secondes à la première mort, 30 à la deuxième, 45 à la troisième, puis 15 secondes de plus par mort. |
| Reconnexion et abandon | Reprise de la place et du contexte du personnage après une coupure, dans la fenêtre de reconnexion. Abandon si aucun joueur ne revient à temps. |

## Prochaines évolutions

| Domaine | Fonctionnalités prévues | Epics |
| --- | --- | --- |
| Objets et récompenses | Butin des monstres à l’issue des combats. | [E-02](08-backlog-epics.md#e-02-butin-de-combat) |
| Arbres de compétences | Dépenser les points de compétence dans des arbres propres à chaque classe. | [E-05](08-backlog-epics.md#e-05-arbres-de-compétences) |
| Évolution des monstres | Types et niveaux qui évoluent avec le temps de survie, progression au-delà du niveau 60 et élites identifiables. | [E-12](08-backlog-epics.md#e-12-évolution-des-monstres) |
| Exploration | Récolte de ressources sur la carte. | [E-06](08-backlog-epics.md#exploration) |
| Services de la colonie | Amélioration d’équipement à la forge, quêtes au comptoir, recrutement et amélioration des PNJ à la Milice, échanges via le coffre commun et brèches dans les murailles. | [E-07 à E-11](08-backlog-epics.md#colonie) |

Chaque epic porte les décisions déjà prises et les questions de conception encore ouvertes. Les autres pistes historiques, dont la construction libre de bâtiments, restent dans [Vision](01-vision.md) et [MVP et décisions ouvertes](04-mvp-et-decisions-ouvertes.md).
