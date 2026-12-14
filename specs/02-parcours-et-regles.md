# Parcours et règles

Mis à jour le 11 décembre 2026. Les éléments marqués **confirmé** proviennent du cadrage. Les autres règles sont proposées ou ouvertes ; le registre complet des confirmations figure dans [la vision](01-vision.md).

## Accueil et regroupement — proposé

Le joueur choisit un pseudonyme et peut créer un lobby privé, rejoindre un lobby par code ou demander une partie rapide. Pour le premier essai technique, créer et rejoindre un salon privé suffit ; la partie rapide fait partie du MVP complet proposé.

Un lobby affiche ses participants, leur classe, sa capacité, son organisateur et l'état « prêt » de chacun. Chaque joueur y choisit sa classe. Un changement de classe remet le joueur en attente. La capacité visée est de **64 joueurs par partie**, choix confirmé. La partie rapide rejoint un lobby public compatible en attente, ou en crée un s'il n'en existe pas. Elle ne recherche pas de niveau de compétence au MVP.

Le serveur contrôle la capacité, réserve les places et refuse les entrées de nouveaux joueurs dans une partie déjà commencée. Cette règle de lobby est distincte du renfort en combat : un joueur déjà présent dans la partie peut rejoindre un allié engagé. Une reconnexion à sa place réservée reste possible.

Proposition : lancement par l'organisateur lorsque le groupe comprend au moins deux joueurs et que tous sont prêts. La partie peut démarrer avant d'avoir atteint 64 participants. Un changement de participants remet les états « prêt » à zéro. Le départ de l'organisateur avant le lancement transfère ce rôle au participant présent depuis le plus longtemps. La durée d'attente et la politique exacte de lancement d'un grand lobby restent à préciser.

## Démarrage collectif — proposé

1. Le serveur verrouille le lobby et initialise la carte, la colonie et les personnages.
2. Chaque client charge les éléments nécessaires et confirme sa disponibilité.
3. Le serveur donne le départ commun. Les chronomètres de combat commenceront au déclenchement de chaque rencontre.

Si un participant ne termine pas le chargement dans le délai prévu, le lancement est annulé et les joueurs connectés reviennent au lobby. Proposition initiale : 30 secondes de délai de chargement, configurable.

## Carte commune et combats — confirmé

La carte est en 2D vue du dessus, sur une grille, avec les assets fournis dans `/Graphics`. Chaque joueur contrôle un personnage. La progression et l'acquisition de compétences sont prévues pour une version ultérieure et sont hors V1.

Hors combat, les personnages se déplacent en continu dans toutes les directions. Ils marchent en diagonale en combinant deux touches et rejoignent le point précis visé par un clic sur le terrain ou la mini-carte. Les monstres avancent eux aussi en continu. Lorsqu'un joueur intercepte un monstre, les deux disparaissent de la carte et une **épée** marque leur position. Les autres joueurs continuent leur activité sur la carte.

Chaque combat possède son propre chronomètre. Les participants préparent leurs actions dans le temps imparti, puis une phase commune résout les actions. Aucun tour global ne bloque les personnages hors combat ni ne synchronise tous les affrontements.

**Confirmé :** le combat adopte une approche rétro inspirée de Dragon Quest et d'Octopath Traveler. Le joueur choisit des actions, des compétences et des cibles ; il n'y a pas de déplacement sur une grille pendant le combat. La mise en scène visuelle exacte, les ressources d'action et les mécaniques spécifiques de ces références ne sont pas définies.

**Confirmé :** une partie vise 64 joueurs simultanés, répartis librement sur la carte et dans les combats ; un combat accueille au maximum 6 joueurs. La limite de 6 concerne les personnages joueurs, sans fixer le nombre de monstres adverses.

## Rejoindre un allié

**Confirmé :** un personnage rejoint le combat d'un autre joueur en cliquant sur l'épée, à condition d'être suffisamment proche.

Le serveur vérifie la position et la disponibilité du personnage. Proposition : un personnage ne peut appartenir qu'à un seul combat et ne peut pas quitter son affrontement pour rejoindre simultanément un autre allié.

**Confirmé :** le combat ne peut pas dépasser 6 joueurs. Proposition d'interface : l'épée indique le nombre de places occupées sur 6 et un état « complet ». Une tentative d'entrée dans un combat complet est refusée sans déplacer ni retirer le personnage de la carte. Le contrôle de capacité et la réservation sont réalisés ensemble côté serveur pour que deux renforts ne prennent pas la même dernière place.

Proposition : la place d'un participant temporairement déconnecté compte toujours parmi les 6 pendant sa réservation de reconnexion. La règle de libération définitive de sa place et le sort de son personnage restent à préciser.

Les détails suivants restent ouverts :

- Distance de renfort : le rayon d'essai est de 96 pixels. La nécessité d'un chemin praticable reste à préciser.
- Moment d'entrée : pendant la préparation en cours ou seulement au prochain tour.
- Existence éventuelle d'une phase réservée aux renforts et autorisation d'entrer à tout moment de la rencontre.
- Affichage à l'arrivée, consentement éventuel et possibilité de fuite.
- Sortie du combat et emplacement des survivants sur la carte.

Proposition technique et fonctionnelle : une demande de renfort ne réinitialise pas le timer et n'ajoute pas d'action au milieu d'une résolution. Si elle arrive pendant cette résolution, le serveur réévalue l'entrée à une frontière de tour. Si le combat se termine entre le clic et le traitement, le personnage reste sur la carte et reçoit une explication.

## États distincts — proposé

La session commune suit le parcours `lobby → chargement → partie en cours → résultat collectif`. Pendant la partie en cours, elle contient zéro, un ou plusieurs combats.

Un combat suit son propre cycle :

```mermaid
stateDiagram-v2
    [*] --> Preparation
    Preparation --> Resolution: délai écoulé ou confirmations complètes
    Resolution --> Preparation: rencontre encore active
    Resolution --> Fin: rencontre terminée
    Fin --> [*]
```

La clôture anticipée par confirmations complètes reste une proposition. Elle ne concerne que les participants du combat considéré. Les personnages hors combat et les participants d'autres rencontres n'interviennent pas dans cette condition.

## Planification et résolution

**Confirmé :** les participants disposent d'un temps de préparation, puis les actions sont résolues dans une phase commune.

**Confirmé :** 20 secondes de préparation par tour. La V1 utilise une action par personnage et une confirmation explicite. Le choix reste modifiable avant confirmation. Les alliés du même combat voient les intentions transmises. Si aucun choix n'est confirmé à l'échéance, le personnage se défend automatiquement. Lorsque tous les personnages actifs ont confirmé, le tour est résolu plus tôt.

Le format de combat est confirmé : sélection d'actions et de cibles. Proposition de base : attaque, défense et compétences, dont un soin. Les coûts, effets de zone, consommables et délais de réutilisation restent à concevoir. La réparation du bâtiment, si elle est retenue, constitue une interaction sur la carte commune.

**Confirmé.** Les actions sont exécutées selon l’initiative. La classe du joueur ou le type du monstre donne sa valeur d’initiative, et les égalités sont départagées par identifiant. L’ordre commun est affiché avant les choix. Un acteur vaincu avant son passage n'agit pas. Une cible devenue invalide transforme l'action en défense sans dépenser de PM.

Le serveur publie le bilan ordonné du tour. Le navigateur rejoue les actions avec les planches de `Graphics/Animations`, montre l’acteur et sa cible, puis affiche les effets et l’issue du tour. Un joueur mis hors combat reçoit encore le bilan du tour fatal. Rien dans cette lecture ne bloque le prochain tour ni les autres affrontements.

### Règles du chronomètre — proposées

- Le serveur est l'autorité sur le début et la fin de chaque tour de chaque combat.
- L'interface affiche l'échéance du combat du joueur en tenant compte du décalage d'horloge estimé.
- Une action est confirmée après l'accusé de réception du serveur.
- Une commande reçue après la clôture du tour est refusée avec un motif clair.
- La déconnexion d'un participant ne met pas son combat en pause.
- L'arrivée d'un renfort n'allonge pas implicitement la préparation.

## Actions disponibles et progression

Chaque classe donne accès à trois actions dès le niveau 1. La liste des actions, leurs effets et les règles prévues pour les gains d’expérience et les arbres de compétences figurent dans [Classes, statistiques et progression](09-classes-statistiques-et-progression.md).

## Heart of the City, invasions et fin de partie

Le **Heart of the City** est le bâtiment central dont les points de vie déterminent la survie de la colonie. Les défenseurs commencent et réapparaissent sur la place au sud du cœur.

La place accueille la forge, le comptoir, la Milice et le coffre commun. Des tronçons de muraille bordent les accès nord et sud. Chaque installation dispose d’un vendeur à l’extérieur. Le joueur doit s’approcher pour lui parler et découvrir le service à venir. Les bâtiments sont fermés et les tronçons de muraille forment des obstacles statiques. Les mécaniques associées figurent dans [le backlog des epics](08-backlog-epics.md#colonie).

Le chargement commun se termine par 90 secondes de préparation. Les défenseurs peuvent se déplacer et prendre position pendant cette période sans apparition de monstres ni combat.

La défense commence ensuite. À chaque apparition, le serveur choisit l’un des quatre points tirés au début de la partie. Les points se trouvent au nord, à l’est, à l’ouest et au sud du centre, chacun dans une région à trois transitions de la région centrale. La fréquence moyenne augmente avec le temps de jeu écoulé depuis la fin de la préparation et varie proportionnellement au nombre de joueurs connectés dans la partie.

Le compte à rebours annonce chaque invasion. Le réglage initial laisse cinq minutes de défense avant la première invasion, puis cinq minutes entre deux invasions. Une invasion dure 90 secondes et multiplie par cinq le rythme d'apparition en cours. Les déplacements et les chronomètres des combats continuent pendant les changements de phase. Les réglages sont détaillés dans [les paramètres de la V1](05-parametres-v1.md).

**Confirmé :** les monstres avancent sur la carte vers le Heart of the City ; les joueurs les interceptent pour déclencher les combats. Lorsqu'un monstre entre en combat, il disparaît de la carte au profit de l'épée et ne poursuit donc plus sa marche pendant cette rencontre. Les monstres qui restent sur la carte continuent leur progression indépendamment des combats.

Les monstres survivants réapparaissent au lieu du combat et reprennent leur marche vers le bâtiment. Un défenseur à proximité du bâtiment peut en réparer une partie des points de vie.

La défense continue tant que le bâtiment tient et que la partie n'est pas abandonnée. La destruction du bâtiment entraîne une défaite collective. La fin de partie clôt les combats, annule les réapparitions en attente et affiche la durée de survie.

## Mort et réapparition à la base

**Confirmé :** lorsqu'un personnage meurt, il réapparaît à la base après `15 × X` secondes, où `X` vaut son nombre de morts plus un.

**Confirmé :** le calcul utilise les morts précédentes, avant la mort courante. La première mort entraîne 15 secondes d'attente, puis la deuxième 30 secondes, la troisième 45 secondes, etc. Dans le code, incrémenter d'abord le compteur total, puis calculer `15 × compteur total` produit le même résultat.

Propositions d'application pour la V1 :

- À zéro point de vie, le personnage entre dans l'état « attente de réapparition » et ne peut plus agir ni rejoindre un combat.
- Le serveur conserve le compteur de morts et l'échéance de réapparition, indépendamment du navigateur. Une reconnexion ne réinitialise pas ces données.
- Le compteur est propre au personnage dans la partie et repart de zéro dans une nouvelle partie.
- L'interface affiche le temps restant avant le retour à la base.
- À l'échéance, le personnage revient avec ses points de vie maximum sur une case praticable proche du Heart of the City ; le placement exact reste à définir.
- Sa place de combattant est libérée à la mort ; après réapparition, il peut rejoindre une rencontre selon les règles normales de proximité et de capacité.
- Une partie terminée n'autorise plus de réapparition, même si une échéance arrive ensuite.

Le retour à la base après la mort est confirmé ; la réanimation en combat n'est pas ajoutée au périmètre V1 proposé.

## Déconnexion et interruption — proposé

Une coupure réseau n'interrompt pas les chronomètres. Proposition : le joueur reprend sa place pendant 60 secondes et retrouve son personnage, son compteur de morts et son contexte courant : carte, combat ou attente de réapparition. La fin d'un combat ou l'échéance de réapparition peut être survenue pendant la coupure.

Une place expirée n'est pas remplacée par un nouveau joueur dans le MVP. Le sort du personnage absent sur la carte reste à fixer ; un personnage engagé utilise l'action par défaut à l'échéance.

Si tous les joueurs sont déconnectés, abandon après 60 secondes sans retour, sauf fin de partie antérieure. Un salon vide avant le lancement est supprimé.

Dans le prototype en mémoire proposé, un redémarrage du serveur interrompt les parties. L'interface explique l'interruption et permet de retourner à l'accueil. Les sauvegardes durables restent hors premier périmètre proposé.
