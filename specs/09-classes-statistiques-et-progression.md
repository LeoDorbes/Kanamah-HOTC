# Classes, statistiques et progression

Les combats, la progression des joueurs et la montée en puissance des monstres sont jouables. Les arbres de compétences et les élites décrivent la suite prévue.

## Classes

Chaque joueur choisit sa classe dans le lobby. Les quatre sprites actuels restent dans le même ordre. La classe détermine le rôle du personnage, ses compétences et les gains de statistiques à chaque niveau.

| Ordre | Classe | Sprite | Rôle au niveau 1 | Actions de départ |
| --- | --- | --- | --- | --- |
| 1 | Guerrier | `001-Fighter01.png` | Mêlée et défense | Attaquer, Frappe héroïque, Défendre |
| 2 | Archer | `021-Hunter02.png` | Tirs et initiative | Tir, Tir précis, Défendre |
| 3 | Mage | `036-Mage04.png` | Dégâts magiques | Étincelle, Trait de feu, Défendre |
| 4 | Prêtre | `030-Cleric06.png` | Soins et soutien | Châtiment, Soin, Défendre |

Changer de classe au lobby remet le joueur en attente. Les statistiques de départ et les compétences ci-dessus sont des réglages d’essai, définis dans [combat.ts](../packages/protocol/src/combat.ts).

## Statistiques et équipement

| Statistique | Effet confirmé |
| --- | --- |
| Robustesse | Augmente les points de vie maximum. |
| Volonté | Augmente le mana maximum. |
| Force | Augmente les dégâts physiques. |
| Intelligence | Augmente les dégâts magiques. |
| Précision | Augmente les dégâts physiques à distance. |
| Défense | Augmente la résistance aux dégâts physiques. |
| Concentration | Augmente la résistance aux dégâts magiques. |

Les bonus des objets équipés s’ajoutent aux statistiques de classe. L’inventaire affiche les statistiques effectives et les bonus des objets. Quand un maximum de PV ou de PM augmente, la réserve actuelle garde sa valeur. Quand le maximum baisse, la réserve est limitée au nouveau maximum.

L’initiative est une valeur propre au profil de classe ou de monstre. L’ordre décroissant est annoncé avant la sélection des actions, avec un départage stable par identifiant.

Les réglages jouables utilisent `16 + 5 × Robustesse` pour les PV max et `2 + Volonté` pour les PM max des joueurs. Une attaque ajoute la Force en mêlée, la Précision à distance ou l’Intelligence en magie à la puissance de l’action. La Défense réduit les dégâts physiques et la Concentration réduit les dégâts magiques, avec un minimum de 1 dégât. Défendre divise le résultat par deux, arrondi au supérieur. Le Soin rend jusqu’à `12 + 2 × Intelligence` PV.

## Expérience et niveaux des joueurs

- Chaque nouvelle partie commence au **niveau 1**. La progression appartient à la partie en cours et se conserve à la réapparition et à la reconnexion dans cette partie.
- **Seule la victoire en combat donne de l’expérience.** Chaque monstre a un budget d’XP, de **100 XP** pour le Rampant. Le budget est divisé entre les participants vivants et connectés encore dans le combat à la victoire. Chacun reçoit un bonus de **5 % de sa part par autre participant présent**, jusqu’à **25 %** à six. Les renforts présents comptent sans condition d’action offensive.
- Le **niveau 2** demande **300 XP**, soit trois victoires solo contre le Rampant. En équipe, le nombre de victoires dépend des parts obtenues. Le niveau suivant demande 400 XP. À partir du niveau 2, le coût d’un passage de niveau augmente de 100 XP tous les huit niveaux. L’excédent d’XP est reporté sur le palier suivant.
- Chaque niveau gagné ajoute automatiquement les bonus de sa classe et **un point de compétence**. Une hausse des PV ou des PM maximum conserve la réserve actuelle.
- Le niveau des joueurs est plafonné à **60**. Un joueur à ce niveau compte encore pour le bonus d’équipe des autres.

| Classe | Gains à chaque niveau |
| --- | --- |
| Guerrier | +1 Robustesse, +1 Force |
| Archer | +1 Précision, +1 Volonté |
| Mage | +1 Intelligence, +1 Volonté |
| Prêtre | +1 Intelligence, +1 Concentration |

| Groupe contre un Rampant | XP totale | XP par joueur, bonus inclus |
| --- | --- | --- |
| Solo | 100 XP | 100 XP |
| Duo | 105 XP | 52,50 XP |
| Six joueurs | 125 XP | 20,83 à 20,84 XP |

Le reliquat d’arrondi est réparti au centième pour conserver le total. La valeur de chaque monstre se règle dans [son profil](../packages/protocol/src/monsters.ts). Le budget d’XP par monstre se règle indépendamment de son niveau et de la cadence d’apparition liée à l’effectif.

Le résultat du combat affiche l’XP gagnée, la part d’équipe et le niveau atteint. La fiche de l’inventaire affiche l’avancement du niveau et les points de compétence accumulés.

## Arbres de compétences

Chaque classe aura son propre arbre, qui contiendra des compétences **actives** et **passives**. Les points gagnés en montant de niveau seront dépensés dans cet arbre. Les compétences actives enrichiront les actions disponibles et les passives modifieront les capacités du personnage.

Le contenu des nœuds, leurs prérequis, leur coût et les règles de réattribution des points restent à définir.

## Évolution des monstres

- Le niveau des monstres suit le **temps écoulé dans la partie**. Il part du **niveau 1** et atteint le **niveau 60 après deux heures**. Le calcul est `1 + plancher(59 × temps écoulé / 120 minutes)`. Les monstres sont au niveau 8 à 15 minutes et 15 à 30 minutes.
- Au-delà de deux heures, les monstres continuent à gagner des niveaux et des statistiques tandis que les joueurs restent plafonnés au niveau 60. Les dégâts des monstres augmentent plus vite au-delà de ce palier pour que la pression finisse par submerger la défense.
- Le nom et le niveau sont visibles sur la carte à proximité. Un monstre garde le niveau, les statistiques et l’XP de son apparition pendant le combat et lorsqu’il revient sur la carte.
- Le Rampant inflige des dégâts physiques. À partir de 15 minutes, un nouvel ennemi a 25 % de chances d’être un Spectre. Son Gémissement spectral inflige des dégâts magiques, réduits par la Concentration. Les deux profils utilisent actuellement le même budget de 100 XP. Leurs coefficients sont réglables dans [monsters.ts](../packages/protocol/src/monsters.ts).

En solo et à niveau égal, les quatre classes battent chaque profil en **2 tours au niveau 1** et **5 tours au niveau 60**. La référence est un duel commencé à pleins PV et PM, avec l’action offensive la plus puissante de la classe à chaque tour, avec ou sans l’équipement de départ.

| Monstre | PV au niveau 1 | PV au niveau 60 |
| --- | ---: | ---: |
| Rampant | 46 | 381 |
| Spectre | 41 | 356 |

**Élites, à détailler plus tard.** Une aura visuelle permet de les reconnaître sur la carte avant de les engager. Ils sont sensiblement plus difficiles à affronter et doivent souvent inciter les joueurs à appeler des renforts.

La difficulté de chaque palier reste à valider en partie longue. Les règles d’apparition et de combat des élites restent à définir.

## Suite du chantier

Les paliers debug de 15, 30 et 120 minutes permettent de comparer des combats solo et en duo contre les deux monstres. Ils avancent les niveaux d’essai et conservent le rythme réel des apparitions. Ces essais servent à régler les profils avant de fixer les premiers nœuds des arbres et la difficulté des élites.
