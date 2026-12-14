# Génération de carte par chunks

## Terrain

Un chunk standard fait **24 × 24 tuiles de 32 pixels**, soit **768 × 768 pixels**. L’atelier accepte une largeur et une hauteur indépendantes de 1 à 12 chunks.

Le générateur calcule, à partir de la graine et des coordonnées du monde, des régions de plaine séparées par des rivières sinueuses et des chenaux. Les régions et les cours d’eau peuvent traverser plusieurs chunks. Le profil organique relie les rives par des ponts ou des passages de terre. L’herbe utilise la découpe `grass` du catalogue et l’eau utilise `001-G_Water01.png`.

La colonie réserve les quatre chunks **(-1, -1), (0, -1), (-1, 0) et (0, 0)** autour de l’origine. Cette réservation est facultative dans l’atelier. Le jeu affiche le cœur, les services et les remparts sur cet emplacement.

### Construction des berges

1. Stocker un matériau par case sur la grille. Générer le réseau d’eau à partir de la graine et des coordonnées ou modifier les cases à la main avec le pinceau de l’atelier. Stocker les ponts sur une couche de traversée au-dessus de l’eau.
2. Pour chaque case d’eau, examiner les huit voisines, y compris au-delà de la frontière d’un chunk. Pour chaque quart, utiliser le bloc inférieur pour le plein, les bords et les angles sortants, la case du haut à droite pour les angles rentrants, et celle du haut à gauche pour une case d’eau isolée.
3. Dessiner les quatre quarts de 16 px dans une case de 32 px. Utiliser les mêmes coordonnées relatives dans chacun des quatre blocs de la planche pour animer la surface à 500 ms par image par défaut.

## Atelier autonome

Lancer `npm run dev:map` depuis la racine du projet, puis ouvrir [l’atelier](http://127.0.0.1:5174). Le serveur du jeu et Colyseus sont facultatifs pour cette commande.

1. Renseigner la largeur, la hauteur, le chunk de départ et la graine. Les paramètres restent dans l’URL. Glisser sur la carte ou utiliser les quatre flèches pour afficher les chunks voisins. Le calque **Régions** colore les zones de terrain et les ponts.
2. Choisir **Plaine vierge** pour partir d’un fond uniforme, ou **Rivière et passage** pour inspecter les raccords sur deux par deux chunks. Sélectionner **Peindre l’eau** ou **Peindre la plaine**, puis glisser sur la carte. Le terrain et les berges se mettent à jour pendant le trait. Les coups de pinceau sont conservés pendant la navigation dans cette graine.
3. Activer **Tester un trajet** et cliquer sur deux points. L’atelier trace un trajet et mesure sa longueur en tuiles.
4. Exporter le résultat en JSON pour récupérer les tuiles et les collisions de chaque chunk, y compris les coups de pinceau.

## Intégration actuelle et validation

La carte jouable charge des chunks générés par partie. Le serveur fixe une graine privée et un instantané de la publication active. L’affichage, la minimap et les collisions proviennent de la même composition. L’eau bloque le déplacement et les ponts ouvrent des traversées.

Le serveur prépare les chemins des quatre points d’apparition vers le cœur. Le calcul du chemin travaille sur les tuiles et franchissements des chunks. Le déplacement au clic conserve sa destination précise et franchit les diagonales seulement si les coins des obstacles laissent assez de place. Les clics servent aux déplacements locaux, jusqu’à quatre chunks de distance.

`npm run test:map` vérifie la reproductibilité, les raccords et la connexité sur plusieurs formats et graines. Le scénario du jeu vérifie aussi les trajets depuis les quatre zones d’apparition et l’accès aux services de la colonie.

## Plan d’intégration de l’atelier au jeu

### 1. Partager et publier le générateur

L’atelier et le serveur utilisent le même module de génération. L’atelier permet de comparer un brouillon à la version publiée sur des graines de référence. Une publication associe une version de l’algorithme et un instantané des recettes, des découpes et des références aux planches. Le bouton **Publier pour le jeu** active cette version pour les prochaines parties. Si l’algorithme a évolué, son code doit être disponible sur le serveur avant l’activation. Les versions utilisées par des parties en cours restent disponibles, et la publication précédente peut être réactivée pour les prochaines parties.

### 2. Créer un monde par partie et charger les chunks à la demande

Le serveur tire une graine à la création de chaque partie et la garde côté serveur. La graine et la version de carte restent attachées à la partie, y compris lors d’une reconnexion. La colonie occupe les quatre chunks réservés autour de l’origine. Sa région et ses voisines directes restent en plaine.

Le serveur génère le sol, l’eau et les franchissements, puis applique la composition des biomes. Il envoie au client les chunks de 24 × 24 tuiles dont il a besoin pour afficher la scène. Les données de terrain, de décors et de collisions proviennent de la même composition. Les positions utilisent les coordonnées signées du monde. Le chargement commence autour de la colonie, puis suit les joueurs avec une couronne de préchargement. Les chunks éloignés peuvent sortir du cache et être régénérés à l’identique. La taille des fenêtres de chargement limite le travail et la mémoire, tandis que le terrain se prolonge au-delà des fenêtres.

### 3. Faire évoluer les déplacements et les apparitions

Le serveur valide les déplacements sur les collisions des chunks et utilise les franchissements entre régions pour planifier les trajets longs. Il calcule ensuite le trajet précis sur les tuiles, pour les joueurs comme pour les monstres.

Au début de la partie, tirer quatre points d’apparition praticables, un au nord, un à l’est, un à l’ouest et un au sud de la région centrale. Chaque point appartient à une région dont la distance minimale à la région centrale est de **trois transitions dans le graphe des régions reliées par des passages**. Les apparitions réutilisent ces quatre points pendant la partie. Chaque point doit disposer d’un chemin praticable jusqu’au cœur. Si la graine ne fournit pas de point admissible dans les quatre directions, en tirer une autre avant de lancer la partie. La cadence des vagues conserve les règles de survie en vigueur.

### 4. Découvrir le terrain et borner les affichages

L’exploration dévoile progressivement le terrain dans la minimap et dans la **carte du monde**, accessible avec **M**. Le serveur enregistre les zones découvertes pendant la partie et les restitue après reconnexion ou après rechargement d’un chunk. La découverte concerne les tuiles situées à huit tuiles ou moins de la case du joueur. Elle est individuelle. La carte ne demande que les zones découvertes du secteur consulté, par lots, et son ouverture ne révèle pas de terrain.

La minimap suit le joueur. La valeur de départ proposée est une fenêtre de **7 × 5 chunks** dans un panneau de **260 × 160 px maximum**, avec un bouton **Base** et une indication de la direction du cœur hors champ. Le zoom de la scène part de la plage actuelle de **0,65× à 2×**. Sa borne basse peut être relevée selon la taille de l’écran pour respecter le budget de chunks affichés.

La carte du monde s’ouvre sur le joueur, avec une vue de départ d’environ **21 × 15 chunks**. Le glisser et les flèches déplacent la vue. La molette et les commandes de zoom changent l’échelle. **Ma position** et **Base** recentrent la vue. **M** et **Échap** ferment la carte. Les rivières, ponts et biomes restent lisibles à distance grâce à un rendu simplifié des zones découvertes.

### 5. Valider par paliers

1. Comparer les chunks du serveur et de l’atelier à même graine et même version, y compris aux coordonnées négatives et aux raccords.
2. Jouer à deux clients dans des directions différentes. Vérifier les traversées, le déchargement puis le retour dans une zone connue, et la reprise après reconnexion.
3. Vérifier sur plusieurs graines la distance des quatre points d’apparition et la route de chacun jusqu’au cœur.
4. Vérifier que la minimap se révèle en explorant, que les zones restent découvertes après reconnexion et que la taille du cache se stabilise. Dans la carte consultable, retrouver une zone explorée hors de la minimap et vérifier que les zones inconnues restent masquées.

## Prochaine étape proposée · Exploration au-delà de la colonie

### Générer un monde, puis afficher une fenêtre

L’origine du monde fixe les quatre chunks de la colonie. Une graine et des coordonnées signées permettent de générer un chunk à la demande. L’atelier demande une fenêtre rectangulaire autour de la position choisie. La position et la taille de cette fenêtre servent à choisir les chunks à afficher.

Le premier profil calcule les régions naturelles entre les rivières principales et les chenaux. Les courbes et largeurs se déduisent de la graine, dans les coordonnées du monde. Pour chaque point, le générateur consulte un nombre borné de rivières et de chenaux voisins. Une région peut couvrir plusieurs chunks et un chunk peut contenir plusieurs régions.

### Délimiter les régions avec des cours d’eau traversables à certains endroits

1. **Planifier l’eau et les passages à l’échelle de plusieurs chunks.** Le premier profil distribue les lits et les traversées sur des intervalles de 72 tuiles. Les positions des confluences et des traversées sont décalées à partir des coordonnées et de la graine. Chaque fenêtre calcule ainsi les mêmes continuités de rivière et les mêmes accès à pied. La disposition des secteurs est indépendante des contours visibles des régions.
2. **Dessiner les lits des rivières.** Les tronçons relient les confluences et encadrent les passages. Dans le profil organique, chaque tronçon tire une largeur cible entière entre 3 et 15 tuiles et une longueur entre 144 et 432 tuiles. Les berges évoluent progressivement d’une cible à l’autre. Un pont peut enjamber la rivière sur toute sa largeur. Appliquer le raccord des berges après avoir lu les cases voisines, y compris au-delà du chunk affiché.
3. **Garantir l’exploration.** Réserver une liaison praticable entre les secteurs voisins. Dans le profil organique, chaque passage a 40 % de chances d’être un pont et 60 % d’être un passage de terre de 5 à 13 tuiles de large. La graine détermine ce choix. L’emprise des ponts est stockée séparément de l’eau animée.

### Valider dans l’atelier avant le chargement à la demande en jeu

1. Générer la même zone dans des fenêtres de 4 × 5 et 12 × 12 chunks, puis demander un chunk isolé. Comparer les tuiles, les limites de région et les passages sur leur zone commune, y compris à coordonnées négatives et dans plusieurs ordres de génération.
2. Afficher les régions, les lits de rivière et les passages. Depuis la colonie, traverser plusieurs régions dans chaque direction. Simuler la fermeture des passages sur une fenêtre assez large pour vérifier que les cours d’eau imposent les détours voulus. Vérifier les silhouettes à l’échelle du jeu.
3. Intégrer le chargement progressif en jeu. Utiliser les connexions entre secteurs pour planifier les longs trajets, puis les collisions des chunks concernés pour les déplacements précis. Valider les premiers trajets des joueurs et des monstres autour de la colonie sur une graine de référence.

### Plan proposé pour des rivières plus organiques

Le profil actuel utilise des cours principaux calculés comme une hauteur en fonction de l’abscisse, des chenaux transversaux et des traversées distribuées par intervalles. Les ondulations locales donnent des virages, mais les directions dominantes et les gabarits se répètent sur une grande fenêtre. La refonte travaille la forme des tronçons et l’organisation du réseau.

L’atelier affiche le profil organique par défaut et propose **Profil précédent** pour une comparaison à la même graine et aux mêmes coordonnées. Le prototype interpole des stations irrégulièrement espacées et fait varier chaque rive. Certains chenaux débouchent dans un bassin de confluence asymétrique. Sur **Rivière et passage**, les extrémités de l’axe sont communes aux deux profils. Les mesures de la démo portent sur l’axe rasterisé et les coupes nord-sud. Le calque **Réseau d’eau et passages** indique les axes, confluences, bassins et passages de terre. Les parties multijoueur utilisent le profil classique pendant la validation visuelle.

Les coupes voisines du profil organique partagent au moins trois tuiles d’eau pour garder le lit continu dans les virages. Les ponts se calent sur le tracé et leur tablier s’étend d’une rive à l’autre. Les berges se referment progressivement de part et d’autre des passages de terre.

Les cours est–ouest et nord–sud partagent le tirage des largeurs et des longueurs. Les chenaux nord–sud suivent des points de contrôle irréguliers qui peuvent les faire pencher dans les deux sens. Les branches alignées de part et d’autre d’une confluence partagent le même tracé et la même séquence de largeurs. Chaque chenal garde une marge sur les côtés pour préserver les traversées des cours est–ouest.

1. **Prototyper la forme sur 2 × 2 chunks.** Garder les mêmes points d’entrée, de sortie et de franchissement entre les deux aperçus. Construire l’axe en 2D à partir de points de contrôle espacés irrégulièrement. Les courbes interpolées partagent leur direction aux jonctions. Enchaîner des portions calmes, des virages ouverts et des virages serrés de tailles différentes. Stocker une largeur par rive le long de l’axe. Garder la largeur et les approches du pont explicites. Le travail de Paris et al. fournit une référence sur la forme des méandres et les mesures de sinuosité. [Authoring and Simulating Meandering Rivers](https://aparis69.github.io/public_html/projects/paris2023_Meanders.html)
2. **Faire varier le réseau à l’échelle de plusieurs chunks.** Définir les exutoires, les confluences et les liaisons par un graphe orienté et reproductible. Ajouter des affluents plus étroits qui rejoignent le cours principal en biais. Faire converger les tracés vers des confluences irrégulièrement espacées, avec un élargissement progressif en aval lorsque cela aide la lecture. Éviter la répétition de cours parallèles et de chenaux perpendiculaires. Les passages garantis pour les joueurs et les monstres restent des contraintes lors du choix des tracés. [Terrain Generation Using Procedural Models Based on Hydrology](https://www.cs.purdue.edu/cgvlab/www/resources/papers/Genevaux-ACM_Trans_Graph-2013-Terrain_Generation_Using_Procedural_Models_Based_on_Hydrology.pdf)
3. **Dessiner les berges en gardant un calcul local.** Rasteriser le lit en fonction de la distance à l’axe et de la largeur de chaque rive. Utiliser de petites variations sur plusieurs cases pour ajouter des anses et des pointes herbeuses. Les secteurs partagent, via la graine et les coordonnées, la position, la direction et la largeur du lit à leur frontière. Un chunk lit les tronçons dans une marge bornée qui couvre leur influence et une case voisine supplémentaire pour les quarts de berge. La géométrie des tronçons peut être mise en cache par secteur. [Procedural Riverscapes](https://perso.liris.cnrs.fr/apeytavi/website/publication/hal-02281637/) · [Dendry](https://cgvlab.github.io/cgvlab/www/publications/Gaillard19I3D/)
4. **Comparer à la même graine dans l’atelier.** Afficher l’ancien et le nouveau profil au zoom du jeu et en vue large, sur trois graines. Montrer les axes, confluences, ponts et limites de chunks. Mesurer la longueur des portions presque rectilignes, la variation de largeur et la sinuosité. Les tests comparent un chunk isolé à plusieurs fenêtres et vérifient la continuité de l’eau, les trajets avec les ponts ouverts ou fermés et l’accès à la réserve de la colonie. [Authoring and Simulating Meandering Rivers](https://aparis69.github.io/public_html/projects/paris2023_Meanders.html)

Le premier livrable est une comparaison visuelle d’un méandre et de son franchissement. Le déploiement du nouveau réseau se décide après examen de cette scène et des vues larges.

## Plan proposé pour la refonte

Les cartes de [l’idéation](ideation/) servent de référence pour la composition. Le premier objectif visuel combine une prairie continue, une lisière qui encadre une clairière, une rivière dont les deux rives se répondent, un pont avec deux approches praticables et un petit dénivelé. Chaque étape a un résultat inspectable dans l’atelier existant.

### 1. Organiser les planches et les biomes

Dans l’onglet **Biomes**, chaque biome associe des planches compatibles. L’identifiant d’un biome reste le même quand son nom change. Une planche est partagée par référence entre les biomes qui l’utilisent. Son nom, son type et son éventuelle animation se règlent une seule fois dans le [catalogue JSON](../packages/protocol/src/terrain-catalog.json). Les découpes d’éléments de l’ancien catalogue ont été retirées.

| Type | Usage |
| --- | --- |
| `SOL` | Construire les surfaces, berges, variations et reliefs. Une planche de sol peut être animée. |
| `DECOR` | Fournir les arbres, plantes, rochers et autres décors à poser sur le terrain. |

L’atelier détecte les PNG de `Graphics/Tilesets` et permet de les rechercher par nom ou par fichier. La planche s’affiche sur une grille de 32 px avec les dimensions lues dans le PNG.

| Biome | Sols principaux | Décors principaux |
| --- | --- | --- |
| Plaine | Séries G pour la terre claire, les ombres, les berges et le relief herbeux | 001-Grassland01 et 047-Flower01 |
| Forêt | Séries G2 pour le sous-bois, la litière et les berges | 002-Woods01, 003-Forest01 et les canopées 036 à 038 |
| Désert | Série Sa pour le sable, le relief rocheux et les transitions d’oasis | 006-Desert01 |
| Neige | Série Sn pour la neige, le sol rocheux, les berges et le relief | 008-Snowfield01 |

### 2. Définir les configurations de génération par biome

L’onglet **Planche** enregistre les éléments de chaque atlas avec un identifiant stable, une catégorie et un rectangle sur la grille de 32 px. La sélection peut exclure des cases. Un décor peut définir son pied, son emprise bloquante et son feuillage. Les raccords automatiques utilisent un bloc de 3 × 4 cases et l’aperçu peut afficher la grille de 16 px. Les éléments animés se découpent sur la première image de la planche.

Dans **Biomes**, la recette référence les éléments par identifiants de planche et de découpe. Elle définit le sol principal, l’eau, les variantes de sol par échelle et couverture, puis les règles de décor par milieu, espacement, densité et support. Le plan du relief de la carte reste à définir. Les recettes de Plaine, Forêt, Désert et Neige sont disponibles dans l’atelier organique. Le jeu actuel utilise le rendu de référence.

Les variantes de sol sont générées en plaques à partir de la graine et des coordonnées du monde. Les raccords consultent les voisins même à la limite du chunk. Les transitions sèches entre biomes utilisent les sols issus des recettes proches. Les décors sont regroupés par milieu, avec une sélection déterministe des emprises qui se chevauchent. Un obstacle conserve une bordure de terre praticable et les abords de la colonie, des ponts et des passages restent libres. L’export enregistre les décors dans le chunk qui contient leur pied.

Le profil organique associe un biome à chaque groupe de régions reliées par les ponts et les passages de terre du générateur. Le tirage donne un poids de 75 % aux groupes de 6 à 12 régions et de 25 % aux groupes de 13 à 24. Ces poids sont conditionnés par le nombre total de régions à répartir localement, ce qui évite de laisser un petit groupe isolé. Les groupes conservent leur taille et leur connexité quand la génération ajuste leurs frontières sur le graphe.

La chaleur et l’humidité varient avec les coordonnées du monde. Le choix du biome tient aussi compte des groupes voisins dans la zone calculée. La région à l’origine du monde et ses voisines directes restent en plaine, même sans réserve de colonie. Si un chenal coupe l’origine, cette règle s’applique aux deux rives. Les groupes sont identiques quel que soit l’ordre de chargement des chunks. Le calque **Biomes et groupes de régions** affiche la répartition dans l’atelier. L’inspection précise la taille complète du groupe et l’export JSON contient ses identifiants.

### 3. Valider le sol animé avec la planche d’eau

**Rivière et passage** affiche un terrain de référence de 2 × 2 chunks. Dans **Paramètres de la planche**, l’atelier permet de configurer le nombre d’images, leur largeur et le délai, puis de voir la séquence animée.

- `001-G_Water01.png` mesure **384 × 128 px** et présente **quatre blocs horizontaux de 96 × 128 px**, soit **3 × 4 cases** par image sur la grille de 32 px. La même découpe se répète avec un décalage de trois colonnes par image.
- Le rendu reconstruit les tuiles d’eau à partir des quarts de la planche selon les tuiles voisines. Le client synchronise l’animation entre les chunks de la carte. La graine, les collisions et les trajets se déduisent du terrain.

### 4. Composer une scène de référence à la main

- Construire un exemple original visible à l’échelle de la caméra dans l’atelier. La scène va d’une clairière à un resserrement de la rivière, puis à un replat boisé accessible par un passage naturel. L’étendre sur un lot de 2 × 2 chunks pour faire traverser une jonction au moins par le relief ou la rivière.
- Enregistrer les matériaux, les niveaux de terrain et les accès de cette scène sous forme de données. Le rendu choisit des morceaux de bord, des angles et des pièces centrales dans le catalogue en lisant les cases voisines. Un pont relie deux zones accessibles. Une falaise sépare deux hauteurs et ses passages autorisés sont explicites.
- Donner à la clairière des bords lisibles avec des plaques d’herbes hautes et des groupes d’arbres, puis placer les petites plantes et les rochers près des rives et des lisières. Garder des espaces suffisamment dégagés pour que la prairie se lise d’un seul tenant.

**Validation.** Comparer la scène aux références à zoom de jeu. Vérifier la lisibilité des hauteurs, des approches du pont, de la silhouette de la clairière et du recouvrement par les arbres. Cette scène fixe la cible de rendu de la génération.

### 5. Générer le sol, puis placer les décors

- Commencer par un plan de la zone entière avec des surfaces de prairie et de forêt, les cours d’eau, les niveaux de relief et les connexions. Réserver la colonie de 2 × 2 chunks et les accès nécessaires à la partie. Chaque lieu est défini par ses dimensions, ses voisins et les passages qui le relient aux autres.
- **Passe de sol.** Donner une forme aux zones en composant quelques configurations validées sur la scène de référence, comme une clairière ouverte, un méandre avec passage ou un replat avec rampe. Déduire les matériaux, les niveaux, les traversées et les pièces de raccord à partir des formes obtenues. L’accès à un pont se décide pendant cette passe, puis son tablier peut être posé avec les éléments visibles.
- **Passe de décor.** Choisir et poser les arbres, rochers, herbes et autres éléments selon leur support, leur position près d’une lisière ou d’une rive et l’espace disponible. Garder les passages réservés libres. Dans l’atelier, utiliser le contrôle des décors pour comparer le sol seul et la scène terminée.
- Calculer la composition en coordonnées de carte avant de la découper en chunks de 24 × 24. Les pièces de bord consultent les voisins même lorsqu’ils sont dans le chunk suivant. Chaque grand décor appartient au chunk qui contient son pied.

**Validation.** Générer trois graines de 4 × 5 chunks dans l’atelier. Comparer les cartes entières et plusieurs vues à l’échelle du jeu. Vérifier que les lieux changent de forme et d’enchaînement, que la prairie reste continue là où c’est prévu et que l’eau, le relief et les lisières franchissent les raccords proprement.

### 6. Vérifier les trajets et intégrer la carte validée

- Dans l’atelier, afficher les niveaux de relief, les obstacles et les traversées retenues. Ajouter des tests de reproductibilité, de continuité aux raccords et d’accès entre zones jouables. Une zone inaccessible prévue pour le décor est déclarée dans la carte.
- Sur la carte de 6 × 4 du jeu, vérifier les quatre départs des monstres, l’approche du cœur, les accès aux vendeurs et le trajet d’un joueur au clic. Les monstres empruntent le plus court chemin praticable, en tenant compte des ponts et des passages de relief. La végétation et la mini-carte sont dérivées des mêmes données que les collisions du serveur.

**Validation.** Tester d’abord les trajets et les raccords sur un lot de graines dans l’atelier, puis jouer une partie sur une graine de référence. L’intégration au jeu intervient après validation visuelle des cartes générées.
