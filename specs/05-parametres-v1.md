# Paramètres du prototype V1

État au 11 décembre 2026. Ce document distingue les choix confirmés des réglages retenus pour rendre le jeu immédiatement testable. Les constantes se trouvent dans [le protocole partagé](../packages/protocol/src/index.ts), les règles dans [game-core](../packages/game-core/src/game.ts).

## Choix confirmés implémentés

| Sujet | Valeur |
| --- | --- |
| Capacité de partie | 64 joueurs dans une même colonie. |
| Capacité de combat | 6 joueurs au maximum ; monstres décomptés séparément. |
| Carte | Grille 2D vue du dessus, déplacement libre hors combat. |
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
| Carte | 48 × 32 cases, tuiles de 32 pixels. |
| Heart of the City | 500 PV ; défaite à zéro. |
| Personnage | 100 PV et 6 PM maximum ; même ensemble d'actions pour les quatre apparences. |
| Déplacement joueur | Une case au plus toutes les 180 ms, chemin validé par le serveur. |
| Déplacement monstre | Une case toutes les 2,5 secondes environ ; première marche légèrement décalée selon le monstre. |
| Interception | Automatique lorsqu'un personnage libre est à une case ou moins d'un monstre. |
| Renfort | Distance de Manhattan de 3 cases ou moins ; entrée pendant la préparation, sans modifier l'échéance. |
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
| Vagues | Cinq ; première après 5 secondes, suivantes espacées de 45 secondes. |
| Taille d'une vague | `(3 + 2 × numéro de vague) × max(1, plafond(joueurs / 4))`, dans le budget d'entités restant. |
| Budget d'ennemis | 128 monstres vivants maximum, carte et combats compris. |
| Monstres | PV : `38 + 8 × vague`. Dégâts de combat : `11 + 2 × vague courante`. |
| Dégâts au bâtiment | À 4 cases ou moins du centre, `4 + vague du monstre` dégâts à chaque étape de déplacement, tant qu'il reste libre. |
| Réparation | À 5 cases ou moins du centre : +15 PV au bâtiment, délai personnel de 8 secondes entre réparations, sans coût en ressources. |
| Victoire | Cinq vagues déclenchées et aucun monstre ni combat restant. |
| Reconnexion | Place conservée pendant 60 secondes ; reprise du personnage, du combat ou de l'attente de réapparition. |
| Lancement | Tous les joueurs présents doivent être prêts ; démarrage à un joueur autorisé pour les essais. |
| Chargement commun | Délai de 30 secondes ; retour au lobby si le chargement collectif échoue. |
| Synchronisation | État public à 10 Hz ; détails de combat envoyés seulement à ses participants lorsqu'ils changent. |
| Stockage | Parties en mémoire, interrompues à l'arrêt du serveur. |

Ces valeurs sont ajustables après les premiers essais. La carte et ses décors utilisent les fichiers de `/Graphics` sans modifier les sources. La V1 n'intègre pas la construction, les PNJ, les améliorations, la fuite, la réanimation en combat, le chat ou une sauvegarde durable.

## Contrôles

- Clic sur le terrain ou la mini-carte : choisir une destination.
- ZQSD, WASD ou flèches : se déplacer.
- Clic sur une épée proche ou sur sa ligne dans la liste des combats : demander un renfort.
- Molette : zoomer ; bouton « Recentrer » : suivre son personnage.
- En combat : choisir une action, une cible si nécessaire, puis confirmer.

