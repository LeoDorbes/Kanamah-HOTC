# Backlog des epics

Le [périmètre fonctionnel](07-perimetre-fonctionnel.md) donne la vue d’ensemble du projet. Ce backlog détaille les prochaines fonctionnalités demandées. Les identifiants sont stables et les numéros servent à retrouver les fiches pendant les discussions.

## Sommaire

| Epic | Fonctionnalité | Statut |
| --- | --- | --- |
| E-01 | [Inventaire du joueur](#e-01-inventaire-du-joueur) | À cadrer |
| E-02 | [Butin de combat](#e-02-butin-de-combat) | À cadrer |
| E-03 | [Statistiques du personnage](#e-03-statistiques-du-personnage) | À cadrer |
| E-04 | [Niveaux du personnage](#e-04-niveaux-du-personnage) | À cadrer |
| E-05 | [Arbres de compétences](#e-05-arbres-de-compétences) | À cadrer |
| E-06 | [Récolte sur la carte](#e-06-récolte-sur-la-carte) | À cadrer |
| E-07 | [Forge](#e-07-forge) | À cadrer |
| E-08 | [Comptoir](#e-08-comptoir) | À cadrer |
| E-09 | [Milice](#e-09-milice) | À cadrer |
| E-10 | [Coffre commun](#e-10-coffre-commun) | À cadrer |
| E-11 | [Murailles et brèches](#e-11-murailles-et-brèches) | À cadrer |

## Objets et récompenses

### E-01 Inventaire du joueur

**Besoin.** Chaque joueur dispose d’un inventaire personnel pour consulter et ranger les objets de son personnage. Le butin, la récolte, la forge et le coffre commun sont liés à cet inventaire.

**À trancher.** Quels objets s’empilent ou s’équipent ? Quelle capacité retenir et que faire lorsqu’elle est atteinte ? Qu’est-ce que le joueur conserve après une mort ou entre deux parties ?

### E-02 Butin de combat

**Besoin.** À l’issue de chaque combat, le jeu traite le butin des monstres et présente aux participants les récompenses qu’ils ont obtenues.

**À trancher.** Quel butin produit chaque type de monstre ? Comment le répartir entre les participants, notamment ceux qui arrivent en renfort ou meurent pendant la rencontre ? Que devient le butin quand un combat est perdu ?

## Progression du personnage

### E-03 Statistiques du personnage

**Besoin.** Chaque personnage possède des statistiques qui influencent son efficacité. L’initiative doit notamment déterminer l’ordre des actions en combat, conformément au choix déjà documenté.

**À trancher.** Quelles statistiques exposer et quels effets leur donner ? Comment les niveaux, l’équipement et les compétences modifient-ils ces valeurs ?

### E-04 Niveaux du personnage

**Besoin.** Chaque personnage peut monter de niveau au cours de la partie.

**À trancher.** Quelles actions font progresser le personnage ? Que débloque un niveau et à quel rythme ? Quels acquis, le cas échéant, persistent entre deux parties ?

### E-05 Arbres de compétences

**Besoin.** Les joueurs peuvent acquérir des compétences et orienter l’évolution de leur personnage par leurs choix dans des arbres de compétences.

**À trancher.** Comment gagne-t-on des points ou des déblocages ? Comment les branches se distinguent-elles ? Quel lien les arbres entretiennent-ils avec les niveaux, et peut-on revenir sur ses choix ?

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
