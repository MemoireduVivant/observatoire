# ADR-SOMMAIRE-01 : les sections deviennent une donnée du tenant

- **Statut :** Accepté. Décisions prises par le porteur du produit le 2026-10-06, complétées le même jour après rédaction des stories, puis amendées le 2026-10-17 (axe « disposition »).
- **Date :** 2026-10-18
- **Source de vérité :** cette ADR, pour les **décisions** (pourquoi, ce qui tombe, ce qui tient). La **forme** de la clé (noms de champs, défauts, repli, validation) vit dans [`docs/admin-config/layout-config.md`](../admin-config/layout-config.md) (page créée par la story `backlog-sommaire-4`, absente d'ici là). En cas de divergence entre cette ADR et un commentaire de code, l'ADR fait foi.
- **Portée :** les deux mondes de l'observatoire (territoire, espèces) ; le module des sections `src/lib/charts/sections.ts`, le sommaire `src/components/navigation/SectionTOC.tsx`, les clés `admin_config` `sections_config`, `stats_config` et `visu_config` et la clé neuve `layout_config`.
- **Historique :** les débats qui ont produit ces décisions (sessions de cadrage des 2026-10-06 et 2026-10-17, relecture du 2026-10-06, Epic 28, story 28-3.2, registre du travail différé) vivaient dans un dossier de travail qui ne fait pas partie du dépôt public. Ils sont cités ici pour mémoire, jamais comme lecture nécessaire : ce dont une décision a besoin pour se comprendre est recopié dans cette page.

---

## 1. Contexte

### Ce qui existait

Une page territoire ou une fiche taxon empile jusqu'à 26 000 px de visualisations. Pour s'y repérer, l'Epic 28 (qualité mobile) a livré **sept sections de lecture fixes** (Espèces, Saisons, Conservation, Dans le temps, Carte, Liste, Présentation), codées dans `src/lib/charts/sections.ts` et un sommaire qui permet d'y sauter (`SectionTOC.tsx`). L'en-tête de `sections.ts` défendait trois choses : un ordre de sections **littéral**, des libellés **figés** (`SECTION_LABELS`) et **aucun paramètre de contexte** (« un contexte serait le premier pas vers deux sommaires par tenant »). Une clé `sections_config` décidait sur quels appareils (petit, moyen, large gabarit) le groupement s'activait.

L'ordre des graphiques, lui, vivait à deux endroits hétérogènes : `stats_config[].order` côté territoire (un tableau), `visu_config.order.fiche` côté fiches (un objet de tables par clé).

### Les deux décisions anciennes que cette ADR révise

**D6 de l'Epic 28.** *Aucune composition ne dépend du viewport : ce qui est affiché et dans quel ordre, est le même sur tous les écrans. La raison la plus dure est que `visibleStats` et `statsOrder` voyagent dans le lien de partage (`?stats=key1,key2,…`, ordre inclus) : une composition qui dépendrait de l'écran casserait l'identité d'une URL partagée.* `sections.ts` en tirait un corollaire pour les sections : ordre fixe, sommaire identique pour tous les tenants, aucun paramètre de contexte ni de rang.

**D13 de la story 28-3.2.** *Le sommaire ne coche rien, ne décoche rien, ne réordonne rien et n'écrit ni `?stats=` ni `?filters` : c'est un outil de navigation, pas de composition.*

### Le besoin

Un tenant renomme chacune de ses statistiques, mais ne pouvait renommer aucune des sept sections qui les regroupent, dans le même écran : un observatoire de flore lisait « Espèces », un tenant qui préférait « Répartition » à « Carte » n'avait aucun recours. Au-delà des libellés, l'admin veut **ranger ses statistiques dans des sections qu'il crée** (titre, description, style), choisir si les titres s'affichent dans la page ou dans le sommaire seul et régler ce que le sommaire montre. C'est aussi le travail préparatoire d'une future phase de blocs paramétrables, qui n'est pas l'objet de cette ADR.

---

## 2. Décisions

### 2.1 D6 de l'Epic 28 : l'étage 1 tient, l'étage 2 tombe

D6 a deux étages, qu'il ne faut pas confondre.

- **Tient (étage 1)** : aucune composition ne dépend du viewport. L'URL, le store partagé et le réglage admin sont identiques sur tous les appareils. Cette décision la **renforce** : elle supprime la seule dimension appareil qui existait dans une composition, `sections_config.gabarits` (§2.3).
- **Tombe (étage 2)** : le corollaire que `sections.ts` en tirait pour les sections, à savoir un ordre de sections littéral, un sommaire identique pour tous les tenants et aucun paramètre de contexte ni de rang. Les sections deviennent une **donnée du tenant, par monde** (territoire, espèces).

Ce qui survit de l'étage 2, écrit en règles vérifiables :

1. **L'ordre des sections n'est jamais dérivé du clic.** Seul l'ordre des graphiques *à l'intérieur* d'une section peut suivre le visiteur et seulement côté territoire (§2.4).
2. **Le successeur de `sectionOf` reçoit le monde, le contexte et le rang, jamais un gabarit ni une largeur.** Une largeur en paramètre serait la violation directe de l'étage 1.
3. **`null` veut dire « hors sommaire »**, jamais « clé inconnue ».
4. **Les sections ne fusionnent pas avec `Axis`** (`src/lib/fiches/registry.ts`) : l'axe décrit le moteur d'exploration (spatial, temporel, taxonomique), la section décrit la lecture. Deux questions, deux tables.

La règle D6 (étage 1) et sa liste fermée d'exceptions de présentation vivent désormais dans [`docs/conventions/variation-par-gabarit.md`](../conventions/variation-par-gabarit.md).

### 2.2 Le titre d'une section est une donnée de la section

La dette des libellés figés est soldée : le titre d'une section est un champ de la section, saisi par l'admin. Les sept sections de `sections.ts` deviennent une **proposition** : l'écran admin offre de « Partir des sections proposées » et une fonction pure du contrat (`proposerLayout`) les produit. Elles ne sont plus le sommaire de quiconque par défaut.

### 2.3 `sections_config` est retirée

Créer des sections suffit à vouloir un sommaire, **sur tous les appareils** : les cases Ordinateur, Tablette et Smartphone disparaissent avec la clé. Le retrait effectif a lieu à la story `backlog-sommaire-11a`.

**Défaut sans réglage : aucune section, aucun sommaire, l'encart « Statistiques » historique.** L'admin n'est pas obligé de construire un tableau de bord par sections. Ce défaut rompt le statu quo d'avant (un sommaire à sept sections sur smartphone et tablette sans aucun réglage). La rupture est acceptée parce qu'aucun tenant n'est servi à un tiers au moment de la décision.

Cette série remplace la story qui avait introduit `sections_config` (`backlog-groupement-sections-par-gabarit`), close. Sa dette de performance passe à la story `backlog-sommaire-2` (§2.10).

### 2.4 `layout_config`, au niveau des décisions

- **Une seule ligne `admin_config`**, nommée `layout_config`.
- **Des sections par monde** (territoire, espèces) et des **réglages de présentation par monde**, dans chaque écran Graphiques de l'admin.
- **Un arbre de profondeur 1** : une section contient des statistiques, jamais une autre section.
- **Source unique de l'ordre et de l'appartenance.** Les attributs par statistique (libellé, icône, titre alternatif, visibilité par défaut, disponibilité) restent dans `stats_config` et `visu_config`. Leurs champs `order` deviennent `@deprecated`, lus par la seule dérivation historique du résolveur ; ils ne sont plus écrits.
- **La racine de l'arbre est un groupe à part entière, sans titre** et non une section implicite : un graphique peut vivre hors de toute section. Quand les titres sont affichés dans la page, les graphiques de la racine forment un groupe sans titre, avec ses propres pilules et son « Tout effacer ».
- **Asymétrie délibérée entre les mondes.** L'ordre du visiteur (le graphique qu'il vient d'allumer se range en fin de sa section) n'existe que **côté territoire**. Sur les fiches, un graphique allumé reprend toujours sa place prévue. Ce n'est pas un défaut de parité et il ne faut pas le « réparer » au nom de la parité.
- **Pas de migration SQL.** Sans ligne `layout_config`, le résolveur dérive une racine plate de l'ordre historique.

La forme (noms de champs, défauts, repli, validation) est dans [`docs/admin-config/layout-config.md`](../admin-config/layout-config.md) et n'est pas recopiée ici.

### 2.5 `visu_config.order.territoire` est un champ mort

Déclaré dans le type de `toggleableVisu.ts` et accepté par le schéma d'écriture, il n'est **écrit par aucun écran** (l'éditeur des fiches se contente de le recopier depuis la valeur stockée) et **lu par aucun chemin de production** : `getAdminOrder` n'est appelé avec le contexte `'territoire'` que par des tests. Son seul appelant de production passe `'fiche'`. L'ordre territoire réel vient de `stats_config`. C'est le reliquat d'un levier « réordonner » du contrat neutre des visualisations, jamais câblé côté territoire.

Conséquence : la dérivation historique de `layout_config` ne le lit pas. Depuis la story `backlog-sommaire-10`, `getAdminOrder` ne lit plus `order` du tout, quel que soit le contexte. Il reste toléré en lecture (le schéma l'accepte), cesse d'être recopié quand l'éditeur cesse d'écrire `order` et part avec la purge des champs `order`, hors de cette série.

### 2.6 D13 de la story 28-3.2 : levée pour les pilules, tenue pour la navigation

- **Levée** pour les **pilules du sommaire**, quand l'admin les permet : allumer ou éteindre un graphique depuis le sommaire est un geste délibéré du visiteur, la même action que le chipset. `?stats=` reflète donc toujours ce qui est affiché.
- **Tient** pour tout geste de **navigation** : le défilement, le saut vers une section et l'`IntersectionObserver` qui suit la section courante n'écrivent jamais dans le store.

### 2.7 D6-bis, condition 1 amendée

D6-bis permet qu'un élément de **présentation** varie selon le gabarit, à trois conditions cumulatives. La condition 1 disait : « aucune clé `admin_config` ne le règle (sinon l'écran admin ment à l'admin) ». Le logo de l'en-tête, réglé par deux échelles (`scale_mobile`, `scale_desktop`), la contredisait déjà.

**Texte amendé de la condition 1** : « aucune clé `admin_config` ne le règle, **ou bien l'aide de l'écran qui règle la clé nomme la variation par gabarit** ».

Le logo devient une ligne conforme et non une exception. La position du bouton Sommaire (réglable à gauche, au centre ou à droite, « Sur smartphone, il reste toujours au centre ») le sera aussi. La condition 3 tient : chaque variation admise est une ligne de la liste fermée et la story `backlog-sommaire-12` y ajoute celle du bouton Sommaire. Le texte complet des trois conditions et la liste fermée sont dans [`docs/conventions/variation-par-gabarit.md`](../conventions/variation-par-gabarit.md).

### 2.8 La disposition, un axe de présentation par monde

- **Deux dispositions, choisies par l'admin seul, par monde** : « Tableau de bord » (la mise en page actuelle, valeur `classique`) et « Bandeau latéral » (valeur `lateral`, écrivable depuis `backlog-bandeau-5`). La série `backlog-sommaire` ne livre que `classique` ; la série `backlog-bandeau` livre le bandeau latéral, après les Journées GeoNature de novembre 2026. Le visiteur ne bascule pas d'une disposition à l'autre. « Tableau de bord » n'est pas l'ancien « mode tableau de bord » des titres : les deux réglages d'affichage des titres (dans la page, ou dans le sommaire seul) vivent dans la disposition `classique`.
- **Les blocs ne dépendent pas de la disposition** : mêmes sections, même ordre, même `?stats=`. La disposition ne change que le contenant. Un seul contenu, rendu dans le bandeau latéral ou dans un menu ; jamais un composant mobile séparé, jamais une seconde page.
- **Seuil à 1024 px**, celui des pages d'accueil. À partir de 1024 px : le bandeau latéral (disposition `lateral`), ou la page actuelle avec son bouton Sommaire (disposition `classique`). Sous 1024 px, un menu plein écran remplace le bouton Sommaire, **quelle que soit la disposition** ; il est livré par `backlog-bandeau` et d'ici là la série `backlog-sommaire` livre le bouton flottant sur tous les écrans.
- **En bandeau latéral, une seule colonne de graphiques.** La mesure de l'Epic 28 qui a refusé une colonne latérale tient : dès 200 px de colonne, à 1280 px de large, des cartes en demi-largeur passent sous leur largeur minimale et défilent alors dans leur carte. Elle tient pour la grille à deux colonnes ; le bandeau latéral ne la rouvre qu'en passant tous les graphiques en pleine largeur.
- **En bandeau latéral, accordéon exclusif** : une seule section ouverte à la fois. Le visiteur dispose d'un interrupteur « Une à la fois / Toutes », que l'admin peut retirer en imposant l'une des deux règles. La section ouverte au chargement est réglable par l'admin. **Replier une section n'est pas la masquer** : le store et `?stats=` n'en savent rien. La section ouverte voyage dans le fragment d'URL, jamais dans un paramètre de requête.
- **L'étage 1 de D6 tient** : passer du bandeau latéral ou du bouton Sommaire au menu sous 1024 px change le contenant, pas la composition (mêmes blocs, même ordre, même URL). C'est une variation par gabarit d'un réglage de l'admin, conforme à la condition 1 amendée (§2.7) si l'aide de l'écran admin la nomme. Sa ligne entre dans la liste fermée avec la série `backlog-bandeau`, pas ici.
- **Amendement du 2026-10-23 (story `backlog-bandeau-9`, D-S31)** à la puce « une seule colonne de graphiques » : elle reste vraie **sous un seuil**. Les demi-largeurs se placent côte à côte quand la colonne des graphiques est au moins aussi large que la grille du classique sur le plus petit écran d'ordinateur (976 px de colonne, environ 1368 px d'écran), par une requête de conteneur nommée (`colonne`), qui mesure la boîte et non l'écran. La mesure de l'Epic 28 tient ; sa conséquence est acceptée au-dessus du seuil : la page a alors au pire le profil du classique à 1024 px, des demi-cartes qui défilent dans leur carte comprises. Détail et mesures : [la doc de la clé](../admin-config/layout-config.md#le-bandeau-latéral-story-backlog-bandeau-5).
- **Amendement du 2026-10-22 (story `backlog-bandeau-1`)** : `lateral` n'est plus seulement réservée. Elle est **lue** (`DISPOSITIONS`) et peut être **aperçue** par un `?preview=`, mais reste **refusée à l'écriture** (`DISPOSITIONS_ECRIVABLES`) jusqu'au contenant (`backlog-bandeau-5`), qui réunit les deux listes. La section ouverte au chargement (`section_initiale`) et la règle des sections ouvertes (`sections_ouvertes`) entrent au contrat, à plat dans `presentation`, inertes sous `classique`. Ce que chaque disposition lit de la présentation : [la doc de la clé](../admin-config/layout-config.md#les-défauts-de-la-présentation).
- **Amendement du 2026-10-23 (story `backlog-bandeau-5`)** : le bandeau latéral existe (`MiseEnPageLaterale`) et `lateral` est **écrivable** : une seule liste, `DISPOSITIONS`, lue et écrite ; `DISPOSITIONS_ECRIVABLES` et le schéma d'aperçu à part sont supprimés, l'aperçu redevient le même objet que l'écriture. Sa ligne entre dans la liste fermée D6-bis. Aucun écran admin ne la pose encore (`backlog-bandeau-6`).
- **Amendement du 2026-10-23 (story `backlog-bandeau-6`)** : la disposition, la règle des sections ouvertes et la section ouverte à l'arrivée se règlent à l'écran Graphiques, carte « Affichage des sections ». L'aide du choix de disposition nomme la variation par gabarit (condition 1 amendée, §2.7) : la ligne D6-bis du bandeau latéral la cite.

### 2.9 Pas d'invariant

La règle d'admission du registre des invariants (`docs/invariants/README.md`, « Barre d'admission ») est : *un invariant entre au registre si et seulement si sa violation casse un tenant payant en silence. Coût du mensonge, pas propreté.* Au moment de la décision, aucun tenant payant n'est servi : aucune règle de cette ADR n'y entre. La protection de « `layout_config` est la source unique de l'ordre » est une **garde de câblage** en cliquet (`src/lib/__tests__/layoutCablage.test.ts`, story `backlog-sommaire-8`, valve `layout-exempt:`), pas un `INV-xxx`.

### 2.10 Gate de performance

Le montage du dispositif de sections a multiplié le coût processeur de la fiche la plus légère de la matrice de mesure, sans cause isolée. **Avant tout rendu de section dans le flux, la fiche légère doit retrouver son coût processeur d'avant le dispositif de sections.** Si la fiche a grossi entre-temps, la référence est le code d'avant, remesuré dans le même régime. Un GO conditionnel est accepté si la cause se trouve dans du code que la story `backlog-sommaire-11a` supprime. Le protocole, le seuil et le relevé vivent dans la story `backlog-sommaire-2`, pas dans cette ADR.

**Amendement du 2026-10-18 (story `backlog-sommaire-2`)** : la cause est isolée et ce n'est pas le dispositif de sections. La carte MapLibre de la fiche taxon, montée d'office sous le premier écran, était composée dès que son canvas entrait dans la marge de peinture du navigateur. Le compositeur logiciel du harnais la relisait à chaque image. Le dispositif n'a fait que raccourcir la page au-dessus de la carte. Remède dans du code qui survit à la story `backlog-sommaire-11a` (la carte se monte à l'approche du lecteur). Le GO n'est donc pas conditionné à la suppression de `sections_config`. Contrainte pour les stories 9, 10, 11a et 11b : un protocole de mesure unique, celui du relevé du 2026-10-18.

---

## 3. Annulé, tient, nouveau

| Annulé | Tient | Nouveau |
|---|---|---|
| Ordre des sections littéral, identique pour tous les tenants (corollaire de D6 dans `sections.ts`) | Aucune composition ne dépend du viewport (D6, étage 1), renforcée par le retrait de `sections_config.gabarits` | Sections par monde, données du tenant, rangées dans `layout_config` |
| « Aucun paramètre de contexte » pour `sectionOf` | Jamais de gabarit ni de largeur en paramètre. `null` = hors sommaire. Pas de fusion avec `Axis` | Le successeur de `sectionOf` reçoit le monde, le contexte et le rang |
| Libellés figés `SECTION_LABELS` | L'ordre des sections n'est jamais dérivé du clic | Titre, description et style : données de la section. Les sept sections deviennent une proposition (`proposerLayout`) |
| `sections_config` et son défaut par gabarit | `?stats=` reflète toujours ce qui est affiché | Défaut sans réglage : aucune section, aucun sommaire, encart « Statistiques » |
| D13 de 28-3.2 pour les pilules du sommaire | D13 pour tout geste de navigation (défilement, saut, `IntersectionObserver`) | Pilules du sommaire, si l'admin les permet |
| Condition 1 de D6-bis dans sa lettre d'origine | Conditions 2 et 3 de D6-bis. La liste fermée | Condition 1 amendée. Liste fermée dans `docs/conventions/variation-par-gabarit.md` |
| Ordre stocké dans `stats_config[].order` et `visu_config.order.fiche` (écriture) | Attributs par statistique dans `stats_config` et `visu_config`. Story 18-14 (un graphique de fiche reprend sa place) | `layout_config` source unique de l'ordre et de l'appartenance. Champs `order` `@deprecated` |
| `visu_config.order.territoire` (champ mort) | | |
| | Colonne latérale écartée par la mesure T0/D5 de l'Epic 28, pour la grille à deux colonnes (le bandeau latéral passe en une colonne sous le seuil de `backlog-bandeau-9`, D-S31. Au-dessus, deux, au pire le profil du classique à 1024 px) | Disposition `classique` / `lateral` par monde (`lateral` livrée par `backlog-bandeau`, écrivable depuis `backlog-bandeau-5`) |

---

## 4. Méthode d'inventaire des lecteurs de l'ordre

L'inventaire part d'une commande, `grep -rlE 'stats_config|visu_config|statsConfig|visuConfig|StatsConfig|VisuConfig' src scripts --include='*.ts' --include='*.tsx'`, hors `__tests__` et fichiers `.test.` et classe chaque fichier dans une seule catégorie par lecture de ses lignes : **A**, il lit ou écrit le champ `order` (ce que la série remplace). **B**, il appelle une fonction de A ou `initFromAdminConfig` (un fichier qui appelle et transporte est classé B). **C**, il ne fait que transporter la prop. **D**, il ne lit que des attributs. **E**, il est la plomberie de la clé (types, schémas, whitelists, preview). **F**, il ne cite les clés qu'en commentaire. **G**, il est un support de test hors `__tests__`. Mesuré au SHA `17aac255` (2026-10-18) : 46 fichiers, soit A 5, B 10, C 8, D 6, E 6, F 9, G 2. **Angle mort** : la commande cherche des noms, pas des flux. Elle ne voit ni les lecteurs en aval du store (`statsOrder` à lui seul compte plusieurs dizaines de fichiers), ni les maillons qui transmettent par `{...props}`. L'inventaire vivant n'est donc pas ce décompte daté, mais la garde de câblage `src/lib/__tests__/layoutCablage.test.ts` (livrée par la story `backlog-sommaire-8`, absente d'ici là), qui rejouera la recherche à chaque passage de la suite et refusera tout nouveau lecteur de l'ordre non déclaré.

---

## 5. Conséquences

- **Les en-têtes de `sections.ts` et de `SectionTOC.tsx` sont en retard sur cette ADR** jusqu'à leur réécriture (story `backlog-sommaire-11a` pour `sections.ts`, story `backlog-sommaire-12` pour `SectionTOC.tsx`). D'ici là, une ligne en tête de chacun renvoie ici : en cas de divergence, l'ADR fait foi. Qui lit ces en-têtes ne doit pas « protéger » l'ordre littéral, les libellés figés ni l'absence de contexte.
- **Ne pas sur-corriger** : ce qui tient (§2.1, §2.6, §2.8) reste une règle. Un ordre de sections dérivé du clic, une largeur en paramètre, un défilement qui écrit dans le store ou une disposition qui change les blocs sont toujours des fautes.
- **`docs/admin-config/sections-config.md`** décrit une clé en cours de retrait ; elle disparaît avec la story `backlog-sommaire-11a`.
- **La parité fiche et territoire a une exception déclarée** : l'ordre du visiteur à l'intérieur d'une section n'existe que côté territoire (§2.4).
- **Aucune migration de base** : une instance sans ligne `layout_config` garde l'ordre historique de ses graphiques, à plat, sans sommaire.
- **Hors de cette décision** : la purge des champs `order` dépréciés ; une rampe de couleur par section ; les blocs paramétrables (texte, image, chiffres clés), qui relèvent d'une phase ultérieure.

---

## 6. Où lire ensuite

- [`docs/admin-config/layout-config.md`](../admin-config/layout-config.md) : la forme de la clé `layout_config` (champs, défauts, repli, validation, écriture par monde). Créée par la story `backlog-sommaire-4`.
- `src/lib/charts/sections.ts` : les sept sections, désormais une **proposition** et non le sommaire de tous les tenants.
- `src/lib/__tests__/layoutCablage.test.ts` : la garde de câblage de l'ordre, inventaire vivant des lecteurs. Livrée par la story `backlog-sommaire-8`.
- [`docs/conventions/variation-par-gabarit.md`](../conventions/variation-par-gabarit.md) : la règle D6 (étage 1), les trois conditions de D6-bis et la liste fermée des variations par gabarit.
- [`docs/invariants/README.md`](../invariants/README.md) : la barre d'admission des invariants et pourquoi aucune règle d'ici n'y entre.
