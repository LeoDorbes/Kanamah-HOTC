# Backlog des epics

Le [périmètre fonctionnel](07-perimetre-fonctionnel.md) donne la vue d’ensemble du projet. Ce backlog détaille les prochaines fonctionnalités demandées. Les identifiants sont stables et les numéros servent à retrouver les fiches pendant les discussions.

## Sommaire

| Epic | Fonctionnalité | Statut |
| --- | --- | --- |
| E-01 | [Inventaire du joueur](#e-01-inventaire-du-joueur) | Jouable |
| E-02 | [Butin de combat](#e-02-butin-de-combat) | À cadrer |
| E-03 | [Statistiques du personnage](#e-03-statistiques-du-personnage) | Jouable |
| E-04 | [Niveaux du personnage](#e-04-niveaux-du-personnage) | Jouable |
| E-05 | [Arbres de compétences](#e-05-arbres-de-compétences) | À cadrer |
| E-06 | [Récolte sur la carte](#e-06-récolte-sur-la-carte) | À cadrer |
| E-07 | [Forge](#e-07-forge) | À cadrer |
| E-08 | [Comptoir](#e-08-comptoir) | À cadrer |
| E-09 | [Milice](#e-09-milice) | À cadrer |
| E-10 | [Coffre commun](#e-10-coffre-commun) | À cadrer |
| E-11 | [Murailles et brèches](#e-11-murailles-et-brèches) | À cadrer |
| E-12 | [Évolution des monstres](#e-12-évolution-des-monstres) | En cours |

## Objets et récompenses

### E-01 Inventaire du joueur

**Besoin.** Chaque joueur dispose d’un inventaire personnel pour consulter et ranger les objets de son personnage. Le butin, la récolte, la forge et le coffre commun sont liés à cet inventaire.

**Décisions.** Le sac contient 24 cases (6 × 4). Un objet occupe une case. Chaque personnage reçoit au départ un collier, un anneau, un chapeau, une armure, des jambières, des bottes et une arme dans son sac. L’équipement comprend un emplacement pour chaque type, avec un deuxième emplacement d’anneau.

Sur la carte, le bouton « Inventaire » ou la touche `I` ouvre le sac. Les emplacements d’équipement sont superposés à l’avatar translucide. Un clic sur un objet ouvre sa fiche avec ses bonus et l’effet sur le personnage. Le joueur l’équipe avec le bouton ou en double-cliquant dans le sac. La pièce remplacée revient dans la case libérée. Déséquiper utilise la première case libre du sac et demande de libérer une place si le sac est plein.

Pour les anneaux, le premier emplacement libre est prioritaire. Quand les deux sont occupés, le joueur choisit dans la fiche lequel remplacer, avec « Anneau 1 » par défaut. Le double-clic utilise ce même emplacement.

Le glisser-déposer reste disponible et un emplacement d’équipement n’accepte que le type correspondant. Déposer un objet dans la zone « Jeter l’objet » le retire de la partie. Le sac et l’équipement sont conservés à la réapparition et à la reconnexion. Une nouvelle partie attribue de nouveau les objets de départ.

**À trancher.** Quelles règles d’empilement et de débordement retenir lorsque le butin et les ressources seront disponibles ? Les bonus des objets équipés sont traités dans [E-03](#e-03-statistiques-du-personnage).

### E-02 Butin de combat

**Besoin.** À l’issue de chaque combat, le jeu traite le butin des monstres et présente aux participants les récompenses qu’ils ont obtenues.

**À trancher.** Quel butin produit chaque type de monstre ? Comment le répartir entre les participants, notamment ceux qui arrivent en renfort ou meurent pendant la rencontre ? Que devient le butin quand un combat est perdu ?

## Progression du personnage

Les règles confirmées et les réglages ouverts sont détaillés dans [Classes, statistiques et progression](09-classes-statistiques-et-progression.md).

### E-03 Statistiques du personnage

**Besoin.** Chaque personnage possède des statistiques qui influencent son efficacité. L’initiative doit notamment déterminer l’ordre des actions en combat, conformément au choix déjà documenté.

**Décisions.** Le joueur choisit Guerrier, Archer, Mage ou Prêtre dans le lobby. Les sept statistiques ont des effets définis sur les PV, le mana, les dégâts et les résistances. Les bonus d’équipement entrent dans le calcul.

**Jouable.** Les quatre classes disposent de profils et d’actions de départ. Les formules et les bonus d’équipement s’appliquent en combat contre le Rampant. Leurs valeurs servent de point de départ pour les essais d’équilibrage.

### E-04 Niveaux du personnage

**Besoin.** Chaque personnage peut monter de niveau au cours de la partie.

**Décisions.** La progression va du niveau 1 au niveau 60 au sein de chaque partie. L’expérience d’une victoire est partagée entre les membres présents à la fin du combat. Le niveau 2 demande trois victoires solo contre le Rampant, puis les paliers augmentent. Chaque niveau gagné donne des points de statistiques selon la classe et un point de compétence.

**Jouable.** Le budget d’XP du monstre se divise entre les membres vivants et connectés à la victoire. Chaque autre participant ajoute 5 % à la part obtenue. Les paliers et les gains de statistiques par classe sont détaillés dans [Expérience et niveaux des joueurs](09-classes-statistiques-et-progression.md#expérience-et-niveaux-des-joueurs).

### E-05 Arbres de compétences

**Besoin.** Les joueurs peuvent acquérir des compétences et orienter l’évolution de leur personnage par leurs choix dans des arbres de compétences.

**Décisions.** Chaque classe a son arbre de compétences actives et passives. Le joueur y dépense les points gagnés en montant de niveau.

**À trancher.** Contenu des branches, prérequis, coûts des nœuds et réattribution des points.

## Exploration

### E-06 Récolte sur la carte

**Besoin.** Les joueurs peuvent récolter des ressources sur la carte et les rapporter à la colonie. Les matériaux récoltés servent à améliorer les équipements à la forge.

**À trancher.** Quelles ressources placer sur la carte et comment se renouvellent-elles ? Que se passe-t-il si plusieurs joueurs récoltent au même endroit ou si un monstre interrompt la récolte ?

## Colonie

La forge, le comptoir, la Milice, le coffre commun et les murailles sont visibles dès le début de la partie. Les joueurs parlent au vendeur devant chaque installation pour accéder à son futur service. Les vendeurs proposent actuellement un dialogue d’attente. Les epics ci-dessous couvrent la mise en œuvre de ces services.

### E-07 Forge

**Besoin.** La forge permet d’améliorer les équipements avec les ressources récoltées sur la carte.

**À trancher.** Quels équipements peut-on améliorer, avec quels matériaux et quels effets ? Les ressources viennent-elles de l’inventaire du joueur, du coffre commun ou des deux ?

### E-08 Comptoir

**Besoin.** Le comptoir permet aux joueurs d’obtenir des quêtes.

**À trancher.** Quels objectifs et quelles récompenses proposer ? Les quêtes et leur progression sont-elles individuelles ou partagées ?

### E-09 Milice

**Besoin.** La Milice permet de recruter et d’améliorer des PNJ qui défendent la cité aux côtés des joueurs.

**À trancher.** Comment financer le recrutement et les améliorations ? Où les PNJ défendent-ils et comment interviennent-ils face aux monstres ou à une brèche ?

### E-10 Coffre commun

**Besoin.** Le coffre commun permet à tous les joueurs d’une même partie de déposer et de retirer des objets partagés.

**À trancher.** Quelle capacité donner au coffre et quels objets y accepter ? Comment traiter deux demandes de retrait portant sur le même objet ?

### E-11 Murailles et brèches

**Besoin.** Les murailles protègent la colonie. Les monstres peuvent les briser par endroits, ouvrir une brèche et franchir la défense pour poursuivre vers le Heart of the City.

**À trancher.** Quelles sections peuvent céder et comment rendre leur état visible ? Les joueurs peuvent-ils réparer une section ou refermer une brèche pendant une invasion ?

## Monstres

### E-12 Évolution des monstres

**Besoin.** La menace évolue au fil de la partie et pousse les défenseurs à s’entraider contre les ennemis les plus forts.

**Décisions.** Les types de monstres évoluent. Leur niveau passe de 1 à 60 en deux heures puis continue à augmenter avec leurs statistiques. Les élites se distinguent par une aura et demandent souvent des renforts.

**Jouable.** Le niveau et les statistiques sont fixés à l’apparition. Le Rampant attaque physiquement et le Spectre inflige des dégâts magiques à partir de la quinzième minute.

**À trancher.** Équilibrage en partie longue et règles d’apparition et de combat des élites. Voir [Évolution des monstres](09-classes-statistiques-et-progression.md#évolution-des-monstres).

## Tenir le backlog à jour

1. Ajouter une ligne au sommaire et une fiche avec le prochain identifiant disponible lorsqu’une fonctionnalité entre dans le périmètre prévu.
2. Garder le besoin établi dans la fiche et déplacer chaque réponse validée de « À trancher » vers « Décisions ». Ajouter des critères d’acceptation observables lorsque la mécanique est prête à être mise en œuvre.
3. Tenir le statut dans le sommaire. Utiliser **À cadrer** pour une idée à préciser, **Prête** pour une fiche aux règles validées, **En cours** pendant la réalisation et **Jouable** dès que le parcours fonctionne dans le jeu. Mettre alors à jour le [périmètre fonctionnel](07-perimetre-fonctionnel.md).

### Modèle de fiche

```markdown
### E-NN Nom de l’epic

**Besoin.** Ce que le joueur pourra faire.

**À trancher.** Questions qui influencent les règles de jeu.

**Décisions.** Règles validées pendant le cadrage.

**Critères d’acceptation.** Comportements à vérifier en jeu.
```
