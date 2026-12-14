# Contrat de la Vue tableau

Ce document fixe ce qu'une Vue tableau doit contenir, dans le monde territoire comme dans le monde espèces et la procédure pour porter une stat sur ce contrat. Il vaut aussi pour le CSV et le tableau du PDF : les trois lisent la même `ChartTableData` (C9).

Origine : cadrage du 2026-10-12, story `backlog-vue-tableau-1`.

## La règle (D-VT1)

**Une table est juste si elle permet de redessiner le graphique tel qu'il est affiché.** Mêmes marques (une ligne par barre, segment, tuile, bulle, point, lien), même niveau taxonomique, même mesure, mêmes regroupements (top-N, « Autres »), mêmes filtres, y compris les filtres de surlignage que le graphique retire de ses données. Les niveaux ancêtres du niveau affiché sont des **colonnes**, pas des lignes.

Une table « plus complète » que le graphique est fausse au même titre qu'une table incomplète.

## Le contrat de colonnes

| | Règle |
|---|---|
| **C1, forme longue** | Une ligne = une marque dessinée. Les matrices (année × groupe, groupe × mois) s'écrivent en forme longue : `Année, Groupe, Nb d'observations`. Les zéros de remplissage (une année sans segment) ne font pas de ligne. |
| **C2, ordre des colonnes** | Dimensions du plus général au plus fin (rangs ancêtres en colonnes), puis le temps, puis **la mesure dessinée**, puis les mesures annexes. |
| **C3, en-têtes** | Le libellé de la mesure avec son unité (`LIBELLE_MESURE` : « Nb d'observations », « Nb d'espèces », « Part (%) »…) ou le nom du rang (`RANG_LIBELLE`). Jamais « Valeur », « Nombre », « Chemin », « Série », « Source », « Cible », « De », « Vers ». Dans un flux, la colonne du nom français dit le rang qu'elle nomme : « Nom français (classe) », « Nom français (famille) ». Jamais deux en-têtes égaux. |
| **C4, taxons** | Un taxon porte son nom français dans une colonne « Nom français », qui suit la colonne du taxon qu'elle nomme (C2 : c'est une dimension). **Une espèce** porte « Nom scientifique », « Nom vernaculaire » (le `nom_vern` TaxRef, la liste brute, comme dans les exports de données, D-N12) et « Nom français » (`nomFrancaisEspece` : la surcharge éditoriale de `noms-fr.tsv`, sinon le premier nom TaxRef). **Un rang supra** porte sa valeur latine telle que le graphique la dessine (D-N2), puis « Nom français ». Le nom vient du helper (`nomAffichableTaxon`, `nomAffichableValeur`), jamais de `TAXON_LABELS_FR` en direct. Sans nom : « Non renseigné » (C6). Jamais le latin dans deux colonnes (D-N1). Détail : [Le nom français d'un taxon](#le-nom-français-dun-taxon-c4). |
| **C5, mois** | En toutes lettres (`MOIS_LONGS`), précédés d'une colonne « N° du mois » (1 à 12). Jamais le libellé d'axe du graphique : « Jan » du cadran et « Janvier » de la courbe donnent la même ligne `1 · Janvier · n`. |
| **C6, cellule vide interdite** | « Non renseigné » (`NON_RENSEIGNE`). Une valeur absente n'est pas un zéro. |
| **C7, contexte** | Au-dessus de la table : le niveau affiché et les filtres actifs, le même texte que la ligne « Filtres » du CSV (story `backlog-vue-tableau-2`). |
| **C8, ordre des lignes** | L'ordre du graphique. Le tri par colonne vient ensuite. |
| **C9, table = CSV = PDF** | Une seule `ChartTableData` pour les trois. |

Aucun total n'est ajouté par le projecteur : un nombre d'espèces ne s'additionne pas entre groupes.

### Le nom français d'un taxon (C4)

Amendement de la série `backlog-noms-fr` (story 4, D4-3. Règles d'affichage : [`docs/conventions/noms-francais.md`](../conventions/noms-francais.md)).

- **Quand la colonne existe.** La dimension le dit, jamais la clé de la stat. Une dimension nommée par son rang (`RANG_LIBELLE` : « Règne », « Embranchement », « Classe », « Ordre », « Famille ») a toujours sa colonne, « Non renseigné » pour une valeur absente du fichier des noms (« Carabidae ») ou dont le nom français est le latin lui-même (« Asparagales »). La dimension « Taxon » des graphiques de la fiche, dont le rang suit le drill, n'a la colonne que si une valeur au moins a un nom français : un sous-groupe INPN est déjà français. Une autre dimension (« Groupe » et « Sous-groupe » INPN, « Catégorie UICN », « Statut », « Axe », un territoire) n'en a pas.
- **Une colonne par ligne**, celle du taxon le plus fin : les ancêtres en colonnes restent latins, comme dans le tabulateur d'arbre. Un flux (`sankey`, `network`) fait exception : l'origine et la cible sont deux dimensions de la même marque, chacune a sa colonne si elle nomme un taxon, sous un en-tête qui dit son rang (C3, décision du 2026-10-22). La classe du Sankey est nommée devant sa catégorie UICN ; la Galaxie ne nomme que la famille, son origine étant un groupe INPN.
- **Le nom se lit sur la valeur écrite**, le latin (D-N2) : `nomAffichableValeur` au rang de la dimension. Une espèce se nomme par `nomAffichableTaxon`, avec son `cd_ref` quand la marque le porte (clé de la surcharge éditoriale).
- **Une espèce sans nom** : « Non renseigné » en « Nom vernaculaire » et en « Nom français ». Un constructeur qui replie un `nom_vern` absent sur le latin ou le `cd_ref` (`topEspeces`) ne fabrique pas un nom vernaculaire : le projecteur l'écarte.
- **Les exports de données ne suivent pas C2** : la liste des espèces (CSV et XLSX du territoire, « Liste des espèces », « Liste patrimoniale »), le GPKG et le CSV de répartition de la fiche ajoutent le nom français en DERNIÈRE colonne (`nom_francais`, ou « Nom français » pour les tables à en-têtes lisibles), sans déplacer ni renommer une colonne existante (D-N12). La Vue tableau, son CSV et son PDF suivent C2 : le nom français vient avec la dimension qu'il nomme, avant la mesure.

## Le projecteur : `projeterTable`

`src/lib/charts/projeterTable.ts`, commun aux deux mondes :

```ts
projeterTable(famille: string, props: unknown, contexte?: ContexteTable): ChartTableData | null
```

- `famille` : la famille de présentation (`presentationKind`, ensemble fermé `FICHE_TABLE_PRESENTATION_KINDS` de `src/lib/charts/presentationKind.ts`).
- `props` : les props que la présentation reçoit, la même source que les pixels.
- `null` : famille non projetable, ou props vides. Pas d'option Tableau.

Le projecteur est ancré par **famille**, jamais par clé de stat. Ce qui est propre à une stat arrive par le contexte. Une garde statique le vérifie (`src/lib/charts/__tests__/projeterTable.sansBrancheParCle.test.ts`). Une autre refuse les en-têtes génériques (`projeterTable.test.ts`, garde d'en-têtes. Son cliquet d'exceptions est vide depuis la story `backlog-vue-tableau-6`).

`buildFicheTableData` (`src/lib/fiches/`) est un alias sans contexte, qui disparaît à la story `backlog-vue-tableau-9`.

### `ContexteTable`

```ts
type MesureTable = 'nb_obs' | 'nb_especes' | 'part_pct' | 'rang' | 'nb_annees' | 'nb_mois' | 'nb_statuts' | 'taux_pct'
  | 'nb_nouvelles_especes' | 'nb_especes_cumule'

interface ContexteTable {
  mesure: MesureTable                    // la mesure DESSINÉE (C2, C3)
  mesuresAnnexes?: MesureTable[]         // lues dans les props si présentes
  dimension?: string                     // libellé de la colonne des catégories
  dimensionCible?: string                // seconde dimension d'un flux (sankey, chord)
  ancetres?: { libelle: string; valeur: string }[]  // colonnes ancêtres (C2)
  niveauAffiche?: string                 // pour la ligne de contexte (C7)
  regroupementAutres?: number            // seuil du pliage « Autres » du graphique (camembert)
  note?: string                          // ce que la table dit d'elle-même (C7), comme un top 10
}
```

Sans contexte, le projecteur prend `{ mesure: 'nb_obs' }` et une dimension neutre (« Catégorie »).

### Les graphiques à drill (`pie`, `swarm`)

Le niveau affiché d'un graphique à drill dépend des filtres : il ne peut pas vivre dans le descripteur (story `backlog-vue-tableau-4`). Deux mécanismes :

- **le niveau nomme la colonne** : le constructeur rend `{ props, contexte: { dimension } }` et l'extracteur se branche par `extracteurProjeteContextuel` (`src/lib/statsRegistry/extracteurProjete.ts`) ; ce contexte complète celui du descripteur, la mesure reste celle du registre ;
- **les ancêtres sont portés par chaque marque** (`ancetres: [{ libelle, valeur }]` sur la bulle ou le secteur), lus dans les observations qui la dessinent (`ancetresParValeur`, `src/lib/drill/niveauTaxonomique.ts`) : une colonne par niveau au-dessus du niveau affiché, filtre posé ou non (l'auto-descente en saute). Une marque « Autres » prend la valeur commune de ses membres, « Regroupé » s'ils diffèrent.

Les mesures annexes d'une marque se lisent sur elle (`nbEspeces`), sauf `part_pct`, calculée sur le total dessiné. Le pliage « Autres » du camembert vit dans `src/lib/charts/regroupementAutres.ts`, appelé par la présentation et par le projecteur quand le contexte porte `regroupementAutres` (donnée du descripteur).

### Les stats temporelles et phénologiques (story `backlog-vue-tableau-5`)

- **barres par niveau** (`bar`) : Observations par année, Évolution des groupes, Richesse par année. Les props portent `ancetres: { <série>: [{ libelle, valeur }] }` ; les colonnes sont `[ancêtres, Année, <niveau affiché>, <mesure>]`, une ligne par segment non nul et la forme longue tient même avec une seule série. L'année d'une barre s'écrit en nombre, comme dans `line` et `bump` ;
- **bump** : `[Année, <dimension>, <mesure>, …annexes]`, une ligne par point dessiné (rang absent ou volume nul omis), triée par année puis par classement ; les annexes se lisent sur le point (`nbObs`). Sous trois années distinctes, le graphique ne dessine rien et la table non plus ;
- **heatmap** : les ancêtres que portent les lignes (`ancetres`) en tête, une ligne par tuile non nulle, mesure `rawY` ;
- **funnel** : `[Période, <mesure>]`, quatre lignes ;
- **calendar** : `[Jour, <mesure>]`, chronologique. Le calendrier du territoire lit une route : sa table se projette depuis les props que le conteneur publie (`EtatVue.props`, `data: [{ day, value }]` et `metric`, qui choisit la mesure). Son descripteur porte `source: 'props'` ; hors carte (PDF), rien n'est publié, d'où l'interdiction de `pdfLayout: 'viz+table'` (garde `descripteurTable.test.ts`).

`selectedAnnee`, `selectedMois` et `selectedFamille` sont des surlignages pour ces graphiques : leurs constructeurs les retirent, comme le graphique et la table montre toutes les années, tous les mois, toutes les familles dessinées.

### Les stats de conservation (story `backlog-vue-tableau-7`)

Toutes les tables de conservation comptent les espèces que le graphique dessine (`especeKeyFeed`, INV-004. Une espèce repliée dans UNE catégorie, celle de son `cd_ref` représentant), avec ses filtres et lisent le même champ de liste rouge que lui (D7-4). Chaque graphique garde sa règle de niveau (story 3) : le Chord passe au sous-groupe dès qu'un groupe est posé, le Sankey suit sa propre chaîne (groupe ou règne, embranchement, classe, ordre, famille), le Marimekko part du niveau « bulle » sans auto-descente.

- **`redListBar`**, **`waffle`** : `[Catégorie UICN, Nb d'espèces]`, dans l'ordre du graphique (de NE à EX pour les barres, effectif décroissant pour le Waffle, l'ordre UICN départageant les égalités). Le Waffle porte l'annexe `part_pct`, sur le total dessiné (`total`) ;
- **`treemap`** sans rang (Statuts réglementaires) : `[Statut, Nb d'espèces]`, le libellé que la tuile affiche (`LABEL STATUT`), plus « Non réglementé » ;
- **`bump`** (Évolution espèces menacées) : la courbe dessine un nombre d'espèces sur une échelle log, pas un rang ; la table aussi ;
- **`chord`** : une ligne par corde, les ancêtres de la source en tête (`ancetres: { <clé>: [{ libelle, valeur }] }`). Le top 10 du graphique est celui de la table et la ligne de contexte le dit (`note`) ;
- **`sankey`** : une ligne par lien ; les filtres posés au-dessus du niveau affiché sont des colonnes ancêtres. Le bouton « Masquer "Non évalué" » est un état de vue que le conteneur publie (`EtatVue.masquerNonEvalue`) : la table masque ce qu'il masque ;
- **`radar`** : `[Axe, <nom du territoire>]`, la valeur brute de chaque axe (`rawValuesByKey`), l'unité dans le libellé de l'axe ;
- **`parallel`** (Profil multi-axes) : `[Famille, une colonne par axe]`, valeurs brutes (`_raw`), jamais la normalisation du dessin ; les axes des props (`axes: [{ champ, mesure }]`) donnent les en-têtes. Aucun seuil : une famille d'une espèce a sa ligne ;
- **`marimekko`** : une ligne par cellule non vide, colonne après colonne et dans l'ordre des catégories, les ancêtres de la colonne en tête ; l'annexe `part_pct` est la part de la cellule dans sa colonne (la hauteur dessinée). La présentation est extraite (`MarimekkoGroupesStatutsPresentation`) pour que ses props existent.

La `note` d'une table (`ChartTableData.note`) s'écrit après les filtres dans la ligne de contexte de la Vue tableau, dans les métadonnées du CSV (`Note: …`) et sous le tableau du PDF.

### Le réseau (`network`)

Une ligne par lien, dans l'ordre des liens : le libellé de la source (`dimension`), celui de la cible (`dimensionCible`), la mesure lue sur le nœud cible (`nbObs`). La Galaxie taxonomique : groupe, famille, observations de la famille. Un nœud famille a pour id `groupe||famille`.

### Les arbres (`treemap`, `sunburst`, `tree`)

Un seul tabulateur pour les trois familles hiérarchiques (story `backlog-vue-tableau-6`, D6-1) :

- une ligne par **feuille affichée**, plus une ligne pour la part propre d'un nœud interne (`ownValue`, INV-008) ; la racine n'est jamais une ligne ;
- une colonne par rang présent dans l'arbre (`RANG_LIBELLE`, puis « Espèce »), lu sur `_level` ou `level` (texte, ou numéro de rang réel pour l'arbre du vivant) ;
- « Nom français » du rang le plus fin de la ligne (C4) : celui d'une espèce par `nomAffichableTaxon` (son `nomVern` TaxRef et son `cd_ref`, porté par le nœud ou en suffixe `|#<cd_ref>` de l'id du treemap de la fiche), sinon celui du rang par `nomAffichableValeur` ;
- la mesure dessinée (`value`), puis les annexes lues sur le nœud (`nbEspeces` pour « Nb d'espèces »), que les constructeurs posent sur chaque nœud (D6-3) ;
- une feuille issue d'un repli (`regroupe: true` : repli de rang, « Autres », coupe du Treemap) porte « Regroupé » dans les rangs plus fins ; un rang manquant porte « Non renseigné » (D6-2).

Un arbre sans rang (treemap des statuts) se tabule en `[<dimension>, <mesure>]`.

Deux règles de lecture des séries (famille `line`) : une série unique donne une colonne de mesure. Autant de séries que `[mesure, ...mesuresAnnexes]` donnent une colonne par mesure, dans l'ordre des séries. Au-delà, les séries sont des catégories et la table passe en forme longue.

### `DescripteurTable`

Champ `table` **obligatoire** sur chaque entrée de `STATS_REGISTRY` (territoire), de `FICHE_VISU_REGISTRY` (fiche, natives) et de `FICHE_PLACEMENT` (fiche, promues) :

```ts
type DescripteurTable =
  | { mode: 'projetee'; mesure: MesureTable; mesuresAnnexes?: MesureTable[]; dimension?: string; dimensionCible?: string; regroupementAutres?: number; source?: 'props' }
  | { mode: 'extraite' }                  // transitoire : extracteur historique pas encore porté
  | { mode: 'liste' }                     // la liste est le tableau (D-VT6), si et seulement si kind: 'table'
  | { mode: 'exemptee'; raison: string }  // D-VT7
  | { mode: 'absente' }                   // transitoire : aucune table aujourd'hui
```

Exemptions écrites : `cartePointages` et `fiche.map` (diffusion : jamais de coordonnées dans une table), `kpiCards` et `fiche.kpi` (déjà une table de chiffres), `fiche.statutsDetail` (déjà une liste, une ligne par statut), les blocs éditoriaux de la fiche.

Garde : `src/lib/statsRegistry/__tests__/descripteurTable.test.ts`. Ses plafonds (`extraite`, `absente`) forment un **cliquet** : une story les baisse quand elle porte une stat, aucune ne les relève. Le site d'appel fiche lit le contexte par `ficheContexteTable(key)` (`src/lib/fiches/ficheChartHost.ts`).

## Porter une stat sur le contrat

1. **Écrire `construire<Stat>`.** Le calcul enfermé dans le `useEffect` ou le `useMemo` du conteneur sort dans une fonction pure exportée (`src/lib/charts/construire/<stat>.ts`), qui rend les props de la présentation à partir des observations, de `speciesData` et des filtres (D-VT2). Les espèces se comptent par `especeComptable` (INV-004) ; les espèces absentes du catalogue sont écartées, comme dans le graphique (D-VT12).
2. **Le conteneur l'appelle pour dessiner.** Aucun recalcul à côté.
3. **Déclarer le descripteur** : `table: { mode: 'projetee', mesure, dimension… }` au registre. Baisser le plafond du cliquet dans `descripteurTable.test.ts`.
4. **Brancher l'extracteur** : `dataExtractor = extracteurProjete(famille, proprietesTable<Stat>, descripteur)`, soit `projeterTable(famille, construire<Stat>(…), contexte)` ; `extracteurProjeteContextuel` quand le niveau affiché nomme la colonne. La signature `DataExtractorFn` ne change pas ; table, CSV et PDF suivent (D-VT9).
5. **Vérifier D-VT1 au navigateur** : la table permet-elle de redessiner le graphique affiché, filtres et drill compris ?

Une famille de présentation nouvelle ajoute une valeur à `COMPONENT_TO_PRESENTATION_KIND`, un `case` au projecteur et un échantillon aux tests. Jamais une branche par clé.
