# Vision

## Pitch

Un jeu de survie coopératif accessible depuis un navigateur. Les joueurs se retrouvent dans un lobby, lancent leur partie ensemble et défendent une colonie contre des hordes de monstres qui arrivent progressivement. Les combats se jouent au tour par tour, avec un temps limité pour décider : l'équipe doit se coordonner et agir rapidement pour survivre.

## Éléments confirmés

| Référence | Élément |
| --- | --- |
| C-01 | Le jeu est accessible par navigateur. |
| C-02 | Le jeu repose sur la coopération entre plusieurs joueurs. |
| C-03 | Un système de matchmaking et/ou de lobby permet de réunir les joueurs. |
| C-04 | Les joueurs démarrent la partie ensemble. |
| C-05 | L'objectif est de faire survivre une colonie. |
| C-06 | Des hordes de monstres arrivent au fil de la partie. |
| C-07 | Les combats fonctionnent au tour par tour. |
| C-08 | Un timer impose de prendre les décisions rapidement. |
| C-09 | Le développement commence sur un projet vide. |
| C-10 | La carte est en 2D vue du dessus, construite sur une grille. |
| C-11 | Les assets fournis dans `/Graphics` servent de base graphique. |
| C-12 | Chaque joueur contrôle un personnage. |
| C-13 | Dans la vision ultérieure, le personnage évolue et acquiert des compétences ; la progression et l'acquisition de compétences sont explicitement hors V1. |
| C-14 | Les joueurs disposent d'un temps de préparation, puis les actions sont résolues dans une phase commune. |
| C-15 | Les joueurs ne participent pas nécessairement au même combat ; un personnage peut rejoindre le combat d'un allié déjà engagé. |
| C-16 | Au déclenchement d'un combat, le personnage et le monstre disparaissent de la carte commune et sont remplacés par une épée représentant l'affrontement. |
| C-17 | Un autre joueur peut rejoindre le combat en cliquant sur cette épée, à condition d'être suffisamment proche. |
| C-18 | Les personnages hors combat se déplacent librement, sans attendre les tours des combats. |
| C-19 | Chaque combat dispose de son propre chronomètre, indépendant des autres combats. |
| C-20 | L'approche est rétro, avec des combats inspirés de Dragon Quest et d'Octopath Traveler, auxquels s'ajoute un timer. |
| C-21 | Les combats reposent sur le choix d'actions, de compétences et de cibles, sans grille tactique ni déplacement à l'intérieur du combat. |
| C-22 | À terme, la colonie comporte quelques bâtiments et PNJ ; construction et amélioration des bâtiments sont des enrichissements ultérieurs. |
| C-23 | Dans le prototype initial, le « Heart of the City » est le seul bâtiment. Ses points de vie déterminent toujours la survie de la colonie. |
| C-24 | La capacité visée est de 64 joueurs simultanés dans une même partie. Il s'agit d'une cible à vérifier en charge. |
| C-25 | Un combat accueille au maximum 6 joueurs simultanément ; cette limite est distincte de celle de la partie. |
| C-26 | Le jeu doit produire un sentiment de « swarm » : de nombreux joueurs coopèrent dans la même session pour défendre la colonie. |
| C-27 | Le bâtiment central à protéger s'appelle « Heart of the City ». |
| C-28 | Les monstres avancent sur la carte en direction du Heart of the City. |
| C-29 | Les joueurs doivent intercepter les monstres pour déclencher un combat. |
| C-30 | Après la V1, les personnages progressent au cours de chaque partie et gagnent des points à dépenser dans l’arbre de leur classe. |
| C-31 | Un personnage mort réapparaît à la base après 15 secondes à sa première mort, puis 30, 45, etc. Le délai vaut `15 × (morts précédentes + 1)` secondes. |
| C-32 | Chaque tour de combat laisse 20 secondes pour préparer son action. |
| C-33 | La résolution suit un ordre d'initiative, destiné à dépendre d'une statistique ; pour la V1, un ordre arbitraire suffit. |

Le nom du jeu et l'univers restent à définir. Les ressources graphiques sont disponibles dans `/Graphics` ; deux exemples de décors et de personnages ont été examinés. La grille sert à la carte commune ; le combat utilise une interface rétro de choix d'actions et de cibles. La distance de renfort et le moment précis d'intégration d'un allié restent ouverts.

## Expérience recherchée — proposée

Le plaisir de jeu repose sur trois éléments : comprendre la menace, répartir les priorités avec les autres joueurs et assumer les conséquences des choix pris sous pression.

La coopération doit produire des décisions concrètes : défendre un allié, rejoindre son affrontement, répartir les menaces autour de la colonie ou réparer les dégâts. Le chronomètre doit créer de la tension tout en laissant le temps de comprendre les actions disponibles.

Une information claire est essentielle : temps restant, état de la colonie, menaces, portée des actions et intentions des alliés. Une défaite doit être explicable par les événements du jeu.

Le sentiment de groupe vient de la présence des joueurs sur la carte, de la multiplication des affrontements et des possibilités de renfort. Proposition : la jauge de chaque épée permet de reconnaître les combats accessibles ou complets. Le résultat de chacun contribue à la défense d'une même colonie.

## Hypothèses pour le premier prototype — proposées

| Sujet | Proposition | Intérêt |
| --- | --- | --- |
| Essais | Commencer les essais fonctionnels à deux, puis monter jusqu'à 64 joueurs actifs simulés et des navigateurs réels. | Vérifie la cible confirmée sans attendre de réunir 64 testeurs humains. |
| Pression | Une fenêtre de décision commune aux participants d'un combat. | Sa durée reste à choisir ; les chronomètres sont indépendants entre combats. |
| Fin du prototype | Défense continue jusqu'à la destruction du bâtiment central ou l'abandon de la partie. | Permet de comparer l'intensité à différents moments d'une partie longue. |
| Session | Réinitialisation de la colonie à chaque partie. | Concentre le travail sur la boucle de survie. |

Ces hypothèses ne fixent pas la conception finale. Les autres bâtiments, les PNJ, la construction, les améliorations et la progression des personnages appartiennent à la vision ultérieure. La V1 se concentre sur l'interception des monstres, les combats, les renforts et la défense du Heart of the City. Des compétences disponibles dès le départ peuvent servir au combat sans système de déblocage.

## Boucle de jeu proposée

1. Rejoindre un lobby et se déclarer prêt.
2. Entrer ensemble sur la carte de la colonie et prendre position pendant 90 secondes.
3. Intercepter les monstres qui avancent vers le Heart of the City, en anticipant les invasions annoncées par le chronomètre.
4. Intercepter un monstre pour engager un combat ou s'approcher de l'épée d'un allié pour le rejoindre.
5. Préparer ses actions avant l'échéance, puis assister à la résolution commune du combat.
6. Après une victoire, reprendre la défense ; après une mort, attendre la réapparition à la base puis repartir.
7. Poursuivre la défense de la colonie jusqu'à la fin de partie, puis consulter le résultat collectif.

## Limites de définition

La gestion de ressources et les règles d'exploration restent ouvertes. La construction et les améliorations sont des enrichissements ultérieurs. Les classes, la progression par partie et l’acquisition de compétences sont décrites dans [Classes, statistiques et progression](09-classes-statistiques-et-progression.md) pour la suite du prototype.

Le [backlog des epics](08-backlog-epics.md) détaille les fonctionnalités demandées pour la suite, dont la progression du personnage, la récolte et les bâtiments de la colonie.

La phase commune de résolution suit un ordre d'initiative. La V1 attribue un ordre arbitraire stable aux acteurs du combat ; une statistique déterminera cet ordre dans une version ultérieure. Les actions sont traitées successivement : un acteur vaincu avant son action ne joue plus pendant ce tour. Les réglages de la V1 sont regroupés dans [les paramètres](05-parametres-v1.md).

