# MVP et décisions ouvertes

Mis à jour le 11 décembre 2026. Les choix confirmés sont distingués du périmètre encore proposé. Aucun délai ni budget de développement n'a été estimé.

## Choix confirmés pendant le cadrage

| Sujet | Décision |
| --- | --- |
| Carte | 2D vue du dessus, construite sur une grille. |
| Graphismes | Utiliser les assets fournis dans `/Graphics`. |
| Contrôle | Un personnage par joueur. |
| Progression | Prévue dans la vision ultérieure ; système de progression et acquisition de compétences hors V1. |
| Tours | 20 secondes de préparation, puis résolution selon une initiative arbitraire pour la V1. |
| Répartition | Les joueurs ne sont pas obligés de participer au même combat. |
| Présence sur la carte | Les combattants disparaissent de la carte et sont remplacés par une épée représentant leur affrontement. |
| Renfort | Cliquer sur l'épée en étant suffisamment proche permet de rejoindre un combat allié. |
| Temps | Déplacement libre hors combat et chronomètres indépendants pour chaque combat. |
| Style de combat | Approche rétro inspirée de Dragon Quest et d'Octopath Traveler : choix d'actions, compétences et cibles, sans grille de combat. |
| Colonie au prototype initial | Un bâtiment avec des points de vie, nommé « Heart of the City ». L’implantation actuelle figure dans le [périmètre fonctionnel](07-perimetre-fonctionnel.md). |
| Colonie ultérieure | Quelques bâtiments et PNJ ; construction et améliorations plus tard. |
| Capacité de partie | Cible de 64 joueurs simultanés dans la même partie, avec un sentiment de « swarm ». |
| Capacité de combat | Maximum de 6 joueurs simultanés dans un affrontement. |
| Menaces | Les monstres avancent sur la carte vers le Heart of the City ; les joueurs les interceptent pour déclencher un combat. |
| Mort | Réapparition à la base après 15 secondes à la première mort, puis 30, 45, etc. |

## Première tranche jouable proposée

Faire jouer deux personnes dans deux navigateurs distincts : elles rejoignent le même lobby privé et entrent sur une carte commune avec les assets existants. Un personnage engage un monstre, une épée apparaît et le second personnage peut s'en approcher pour rejoindre la rencontre.

Cette rencontre permet de choisir une action sous timer et d'observer la même résolution. Les actions de départ restent fixes ; aucun déblocage ni gain d'expérience n'est inclus en V1. Une mort déclenche une attente de réapparition à la base avec une durée croissante.

La tranche suivante doit démontrer deux combats simultanément actifs avec des participants distincts et des échéances indépendantes. La première validation ne doit donc pas se limiter à une arène regroupant systématiquement toute l'équipe.

La cible du prototype inclut ensuite une validation à 64 clients actifs dans une même partie. Les essais initiaux à deux ne réduisent pas cette capacité visée.

## MVP complet proposé

| Domaine | Contenu minimal |
| --- | --- |
| Accès | Pseudonyme et session invitée, sans compte obligatoire. |
| Regroupement | Lobby privé, code, états « prêt », puis partie rapide vers un lobby public compatible. |
| Lancement | Départ collectif après chargement ; capacité cible de 64 joueurs, sans obligation de remplir la partie avant le lancement. |
| Carte | Une carte fixe sur grille avec le Heart of the City, des monstres qui s'en approchent et des déplacements libres. |
| Combats | Rencontres rétro distinctes, limitées à 6 joueurs, avec épées sur la carte et chronomètres indépendants. |
| Renforts | Clic sur une épée proche, contrôle serveur de la distance et transfert cohérent du personnage. |
| Actions | Choix d'une action ou compétence et d'une cible sous timer, sans grille de combat ; effets et coûts à définir. |
| Actions de départ | Ensemble fixe d'actions et de compétences ; progression et acquisition hors V1. |
| Mort et retour | Compteur de morts, délai croissant de réapparition et retour à la base gérés par le serveur. |
| Coopération | Intentions visibles dans un combat, signalement des affrontements et état partagé de la colonie. |
| Ennemis | Un type initial qui marche vers le bâtiment et peut être intercepté. Apparitions aléatoires de plus en plus fréquentes, avec des invasions temporaires. |
| Résultat | Défense continue jusqu'à la destruction du bâtiment ou l'abandon. Bilan avec durée de survie. |
| Réseau | Reconnexion limitée dans le temps, refus lisible des commandes invalides ou expirées. |
| Visuels | Sélection cohérente des assets existants ; formes temporaires pour les éléments manquants. |
| Charge | Essais progressifs jusqu'à 64 clients actifs dans la même room, avec plusieurs répartitions entre carte et combats. |

## Ordre de réalisation proposé

1. Poser les paramètres ajustables des dégâts, des apparitions, des invasions et des actions de départ.
2. Implémenter les renforts, la résolution selon l'initiative et les capacités distinctes de 64 joueurs par partie et 6 par combat.
3. Construire la carte et le personnage à partir d'une sélection d'assets.
4. Relier deux clients au même serveur, avec lobby et démarrage commun.
5. Ajouter une rencontre, l'épée cliquable, le renfort de proximité et le timer.
6. Valider deux combats parallèles et les transferts carte/combat.
7. Ajouter la marche des hordes, les dégâts au bâtiment, les morts et réapparitions pour compléter la boucle de défense.
8. Monter les essais en charge jusqu'à 64 clients actifs, vérifier les coupures réseau, déployer pour les essais et ajuster l'équilibre.

Le prototype utilise maintenant les réglages recensés dans [les paramètres V1](05-parametres-v1.md). Les lignes de questions restantes constituent des sujets de réglage et d'évolution, sans empêcher les essais de cette version. La progression est hors périmètre.

## Critères d'acceptation proposés

- Deux navigateurs sur des machines distinctes rejoignent la même partie et voient une carte commune cohérente.
- Un lobby plein ou lancé refuse une nouvelle entrée, sans empêcher les renforts de joueurs déjà présents dans la partie.
- Le départ commun se produit une seule fois après chargement des participants.
- Un combat retire les combattants de la carte et crée une épée liée à la bonne rencontre.
- Un joueur trop éloigné ne peut pas rejoindre en falsifiant la commande du navigateur.
- Un allié proche peut rejoindre le combat sans dupliquer son personnage ni prolonger le timer.
- Un combat accueille jusqu'à 6 joueurs ; un septième est refusé et reste sur la carte, y compris si plusieurs demandes arrivent pour la dernière place.
- Deux rencontres peuvent avancer indépendamment pendant que les personnages libres continuent leurs déplacements.
- Une action est appliquée une seule fois et uniquement dans le combat et le tour autorisés.
- Tous les participants d'un combat retrouvent le même état après sa résolution.
- La fin d'un combat retire son épée et restitue les personnages selon la règle de sortie retenue.
- Les monstres libres avancent vers le Heart of the City ; un monstre engagé en combat est retiré de la carte jusqu'à l'issue de la rencontre.
- Une mort est comptabilisée une seule fois et déclenche un délai de réapparition conforme à la convention de comptage retenue.
- Une reconnexion conserve le compteur de morts et l'échéance de réapparition, ou retrouve le personnage déjà revenu à la base.
- La fin de partie empêche toute réapparition tardive.
- La reconnexion retrouve le bon personnage et son contexte courant.
- La fin collective ferme les combats encore actifs et produit un résultat compréhensible.
- Un lobby de capacité 64 refuse une soixante-cinquième place ; les réservations ne permettent pas de dépasser la capacité.
- Un scénario de charge fait jouer 64 clients dans la même partie avec déplacements, actions et renforts. Les mesures de matériel, trafic et latence sont consignées.
- La validation couvre des combats de 6 joueurs, de nombreux petits combats et jusqu'à 64 combats solos si chacun peut engager un monstre distinct.
- Un navigateur réel affiche la carte avec de nombreux personnages ou marqueurs et reste utilisable ; le scénario automatisé réseau ne suffit pas à vérifier le rendu.

La vérification initiale est documentée dans [les résultats de validation](06-validation-v1.md) : 16 tests automatisés, parcours dans deux onglets et charge de 64 clients actifs. La mesure locale ne démontre pas à elle seule une capacité sur tout hébergement ou un équilibre satisfaisant pour 64 joueurs humains.

## Hors périmètre initial proposé

Système de progression pendant ou entre les parties, expérience, niveaux, acquisition de compétences, comptes permanents, sauvegarde après arrêt du serveur, monde persistant, classement compétitif, boutique, matchmaking par niveau, génération procédurale, PNJ et bâtiments supplémentaires, construction et amélioration des bâtiments, chat vocal intégré, application mobile native et architecture distribuée.

Le prototype vise provisoirement l'ordinateur ; la prise en charge du mobile tactile reste ouverte. L'évolution du personnage appartient à la vision ultérieure et ne fait pas partie de cette V1.

Les évolutions demandées depuis ce cadrage sont suivies dans le [backlog des epics](08-backlog-epics.md).

## Réglages à réévaluer après les essais

| Priorité | Question | Proposition éventuelle |
| --- | --- | --- |
| Renforts | La portée et le moment d'entrée conviennent-ils ? | Rayon de 96 pixels et entrée pendant la préparation en cours sans modifier le timer. |
| Dégâts au bâtiment | La pression reste-t-elle lisible et équilibrée ? | V1 : dégâts périodiques lorsqu'un monstre libre est proche du bâtiment. |
| Pendant les essais | Les phases et la montée en intensité donnent-elles le rythme voulu ? | 90 secondes de préparation puis 5 minutes de défense entre les invasions de 90 secondes. |
| Réparation | Faut-il ajouter une ressource partagée ? | V1 : réparation gratuite de 15 PV toutes les 8 secondes par personnage proche. |
| Avant une fuite éventuelle | Peut-on fuir et que deviennent les monstres si tous les joueurs d'un combat meurent ? | Proposition : les monstres survivants reprennent leur marche ; fuite à définir. |
| Sortie de combat | Le retour au lieu du combat fonctionne-t-il bien ? | V1 : survivants au lieu de l'épée, monstres survivants de nouveau en marche ; fuite hors périmètre. |
| Avant l'accueil de grands groupes | Comment lancer sans attendre indéfiniment tous les joueurs d'un lobby pouvant atteindre 64 places ? | Lancement par l'organisateur avec un groupe prêt ; seuil, délais et sort des absents à préciser. |
| Avant l'équilibre à grande échelle | Le rythme est-il adapté aux grands groupes sur la durée ? | Cadence proportionnelle au nombre de joueurs connectés. L'équilibrage avec les futurs PNJ reste à tester. |
| Essais solo | Quels réglages spécifiques seraient utiles pour tester seul ? | Départ solo permis avec une cadence calculée pour un défenseur. |
| Avant la diffusion | Ordinateur uniquement ou mobile tactile aussi ? | Ordinateur d'abord. |
| Avant une livraison durable | Faut-il reprendre après arrêt ou sur plusieurs jours ? | Sessions en mémoire pour le prototype. |

La V1 retient une carte commune, des combats rétro sans grille, les épées de renfort, les horloges indépendantes, le Heart of the City, les hordes à intercepter, les capacités de 64/6, les tours de 20 secondes, l'initiative arbitraire et la réapparition à 15, 30, 45 secondes. La progression et l'acquisition de compétences sont reportées.
