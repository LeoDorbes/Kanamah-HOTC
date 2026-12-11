# Paramètres du prototype V1

État au 11 décembre 2026. La carte et les constantes se règlent dans [settings.ts](../packages/protocol/src/settings.ts). [Le moteur de jeu](../packages/game-core/src/game.ts) applique ces réglages.

## Choix confirmés implémentés

| Sujet | Valeur |
| --- | --- |
| Capacité de partie | 64 joueurs dans une même colonie. |
| Capacité de combat | 6 joueurs au maximum ; monstres décomptés séparément. |
| Carte | Carte 2D vue du dessus, composée de tuiles. Déplacements continus hors combat. |
| Combat | Interface rétro de choix d'action et de cible, sans grille. |
| Chronomètre | 20 secondes par tour, propre à chaque combat. |
| Résolution | Initiative arbitraire stable en V1 ; statistique d'initiative prévue ultérieurement. |
| Renfort | Cliquer sur l'épée d'un combat en étant assez proche. |
| Objectif | Défendre le Heart of the City contre les monstres qui marchent vers lui. |
| Mort | Réapparition à la base ; délai de 15 secondes multiplié par le numéro de la mort dans la partie. |
| Progression | Aucun système d'expérience, de niveaux ou d'acquisition de compétences en V1. |

## Réglages d'essai retenus

| Paramètre | Valeur initiale |
| --- | --- |
| Carte | 144 × 96 tuiles de 32 pixels, soit trois fois les dimensions d'origine sur chaque axe. |
| Heart of the City | 500 PV ; défaite à zéro. |
| Personnage | 100 PV et 6 PM maximum ; même ensemble d'actions pour les quatre apparences. |
| Déplacement joueur | Environ 178 pixels par seconde dans toutes les directions. Au clavier, le personnage s'arrête au relâchement. Au clic, il contourne les obstacles et rejoint le point visé. |
| Déplacement monstre | Environ 13 pixels par seconde en continu vers le Heart of the City. Les monstres contournent les obstacles. |
| Interception | Automatique lorsqu'un personnage libre est à 32 pixels ou moins d'un monstre, avec un passage direct entre les deux. |
| Renfort | À 96 pixels ou moins en ligne droite. Entrée pendant la phase de choix du tour sans modifier l'échéance. |
| Confirmation | Une action confirmée est verrouillée ; si tous les acteurs joueurs actifs ont confirmé, résolution anticipée. |
| Absence de choix | Défense automatique à l'échéance. |
| Attaque | 18 dégâts. |
| Frappe héroïque | 32 dégâts, coût de 2 PM. |
| Soin | 30 PV rendus à un allié vivant, coût de 2 PM. |
| Défense | Dégâts divisés par deux jusqu'à la prochaine action du personnage. |
| PM | Récupération d'un PM après une action effectivement exécutée. |
| Initiative provisoire | Valeur stable dérivée de l'identifiant de chaque acteur, avec départage par identifiant. |
| Cible devenue invalide | Défense sans dépense de PM ; un acteur déjà vaincu n'agit plus. |
| Réapparition | Points de vie et PM restaurés ; placement autour de la base. Le compteur de morts est conservé pendant la partie. |
| Combat perdu | Les monstres survivants réapparaissent sur la carte et reprennent leur marche. |
| Préparation | 90 secondes de déplacement libre, sans monstres ni combat. |
| Invasions | Après cinq minutes de défense, le rythme d'apparition est multiplié par cinq pendant 90 secondes. Le cycle se répète. |
| Cadence de base | Au début de la défense, un monstre toutes les 45 secondes en moyenne par joueur connecté. La fréquence moyenne double après 45 minutes de défense, invasions comprises, et continue d'augmenter linéairement. |
| Variabilité | Intervalle variable de ±20 %. Le premier intervalle dure 10 % d'un intervalle normal pour annoncer rapidement la reprise de la défense. |
| Positions d'apparition | Quatre zones de 4 × 4 tuiles à deux tuiles des bords, une dans chaque coin de la carte. Le point choisi doit être praticable et situé à au moins deux tuiles des joueurs libres sur la carte. |
| Vendeurs | Cinq devant la forge, le comptoir, la Milice, le coffre commun et les murailles. Dialogue d’attente possible à deux tuiles ou moins avec un trajet direct. |
| Budget d'ennemis | 2 048 monstres maximum sur la carte et en combat. Les apparitions sont suspendues à cette limite. |
| Monstres | 46 PV et 13 dégâts en combat. |
| Dégâts au bâtiment | À 128 pixels ou moins du centre, un monstre libre inflige 5 dégâts toutes les 2,5 secondes. |
| Réparation | À 160 pixels ou moins du centre, le joueur peut réparer 15 PV toutes les 8 secondes, sans coût en ressources. |
| Fin de partie | Survie continue jusqu'à la destruction du cœur ou l'abandon. |
| Reconnexion | Place conservée pendant 60 secondes ; reprise du personnage, du combat ou de l'attente de réapparition. |
| Lancement | Tous les joueurs présents doivent être prêts ; démarrage à un joueur autorisé pour les essais. |
| Chargement commun | Délai de 30 secondes ; retour au lobby si le chargement collectif échoue. |
| Synchronisation | État public à 10 Hz ; détails de combat envoyés seulement à ses participants lorsqu'ils changent. |
| Stockage | Parties en mémoire, interrompues à l'arrêt du serveur. |

Ces valeurs sont ajustables après les premiers essais. La carte et ses décors utilisent les fichiers de `/Graphics` sans modifier les sources. Les vendeurs sont des PNJ fixes avec une ligne de dialogue. Les mécaniques des bâtiments et les défenseurs recrutables restent à détailler dans [le backlog des epics](08-backlog-epics.md#colonie).

Hors invasion, à 10 minutes de partie, un joueur voit apparaître un monstre toutes les 38 secondes en moyenne. L'intervalle moyen passe à 24 secondes à 40 minutes et à 12 secondes à deux heures. Pour un groupe, ces intervalles sont divisés par le nombre de joueurs connectés.

## Contrôles

- Clique sur le terrain ou la mini-carte pour rejoindre le point visé.
- Maintiens ZQSD, WASD ou les flèches pour marcher. Combine deux directions pour aller en diagonale.
- Clic sur une épée proche ou sur sa ligne dans la liste des combats : demander un renfort.
- Molette : zoomer ; bouton « Recentrer » : suivre son personnage.
- À proximité d’un vendeur, cliquer sur lui ou sur « Parler » pour ouvrir son dialogue.
- En combat : choisir une action, une cible si nécessaire, puis confirmer.

