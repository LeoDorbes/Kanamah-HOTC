# Paramètres du prototype V1

La carte et les constantes se règlent dans [settings.ts](../packages/protocol/src/settings.ts). Les profils et les actions sont définis dans [combat.ts](../packages/protocol/src/combat.ts). [Le moteur de jeu](../packages/game-core/src/game.ts) applique ces réglages.

## Choix confirmés implémentés

| Sujet | Valeur |
| --- | --- |
| Capacité de partie | 64 joueurs dans une même colonie. |
| Capacité de combat | 6 joueurs au maximum ; monstres décomptés séparément. |
| Carte | Carte 2D vue du dessus, composée de tuiles. Déplacements continus hors combat. |
| Combat | Interface rétro de choix d'action et de cible, sans grille. |
| Chronomètre | 20 secondes par tour, propre à chaque combat. |
| Résolution | Initiative définie par le profil de classe ou de monstre. |
| Renfort | Cliquer sur l'épée d'un combat en étant assez proche. |
| Objectif | Défendre le Heart of the City contre les monstres qui marchent vers lui. |
| Mort | Réapparition à la base ; délai de 15 secondes multiplié par le numéro de la mort dans la partie. |
| Progression | Niveaux 1 à 60 par partie. Les 100 XP du Rampant sont divisés entre les joueurs présents à la victoire, avec un bonus de 5 % par allié présent. Voir [Classes, statistiques et progression](09-classes-statistiques-et-progression.md). |

## Réglages d'essai retenus

| Paramètre | Valeur initiale |
| --- | --- |
| Carte | 144 × 96 tuiles de 32 pixels, soit trois fois les dimensions d'origine sur chaque axe. |
| Heart of the City | 500 PV ; défaite à zéro. |
| Personnage | Niveau 1. Classe choisie dans le lobby, avec ses propres statistiques et actions de départ. |
| Inventaire | Sac de 24 cases (6 × 4), sept objets de base et huit emplacements d’équipement dont deux pour les anneaux. |
| Déplacement joueur | Environ 178 pixels par seconde dans toutes les directions. Au clavier, le personnage s'arrête au relâchement. Au clic, il contourne les obstacles et rejoint le point visé. |
| Déplacement monstre | Environ 13 pixels par seconde en continu vers le Heart of the City. Les monstres contournent les obstacles. |
| Interception | Automatique lorsqu'un personnage libre est à 32 pixels ou moins d'un monstre, avec un passage direct entre les deux. |
| Renfort | À 96 pixels ou moins en ligne droite. Entrée pendant la phase de choix du tour sans modifier l'échéance. |
| Confirmation | Une action confirmée est verrouillée ; si tous les acteurs joueurs actifs ont confirmé, résolution anticipée. |
| Absence de choix | Défense automatique à l'échéance. |
| Attaque et compétences | Les dégâts et soins dépendent des statistiques. Chaque classe possède une attaque gratuite et une compétence à 2 PM. Voir [Classes, statistiques et progression](09-classes-statistiques-et-progression.md). |
| Défense | Dégâts divisés par deux jusqu'à la prochaine action du personnage. |
| PM | Récupération d'un PM après une action effectivement exécutée. |
| Initiative | Archer 14, Prêtre 11, Mage 9, Rampant 8, Guerrier 7. Départage par identifiant à égalité. |
| Cible devenue invalide | Défense sans dépense de PM ; un acteur déjà vaincu n'agit plus. |
| Réapparition | Points de vie et PM restaurés ; placement autour de la base. Le compteur de morts est conservé pendant la partie. |
| Combat perdu | Les monstres survivants réapparaissent sur la carte et reprennent leur marche. |
| Préparation | 90 secondes de déplacement libre, sans monstres ni combat. |
| Invasions | Après cinq minutes de défense, le rythme d'apparition est multiplié par cinq pendant 90 secondes. Le cycle se répète. |
| Cadence de base | Au début de la défense, un monstre toutes les 45 secondes en moyenne par joueur connecté. La fréquence moyenne double après 45 minutes de défense, invasions comprises, et continue d'augmenter linéairement. |
| Variabilité | Intervalle variable de ±20 %. Le premier intervalle dure 10 % d'un intervalle normal pour annoncer rapidement la reprise de la défense. |
| Positions d'apparition | Quatre points tirés au début de la partie, un par direction cardinale. Chaque point est dans une région à trois franchissements de la région centrale et relié au cœur. À l’apparition, le point doit être situé à au moins deux tuiles des joueurs libres sur la carte. |
| Vendeurs | Cinq devant la forge, le comptoir, la Milice, le coffre commun et les murailles. Dialogue d’attente possible à deux tuiles ou moins avec un trajet direct. |
| Budget d'ennemis | 2 048 monstres maximum sur la carte et en combat. Les apparitions sont suspendues à cette limite. |
| Monstres | Niveau fixé à l’apparition, de 1 au départ à 60 après deux heures, puis progression continue. Rampant à morsure physique et Spectre à dégâts magiques. Le Spectre représente 25 % des nouvelles apparitions à partir de 15 minutes. |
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
- Sur la carte, cliquer sur « Inventaire » ou appuyer sur `I`. Un clic sur un objet ouvre sa fiche. Choisir « Équiper » ou « Déséquiper » pour agir, ou double-cliquer sur un objet du sac pour l’équiper ou remplacer la pièce portée. Le glisser-déposer permet aussi de réorganiser le sac.
- En combat : choisir une action, une cible si nécessaire, puis confirmer.

