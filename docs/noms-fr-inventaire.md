# Les surfaces qui nomment un taxon : inventaire par le rendu

> **Pourquoi ce document existe.** La série `backlog-noms-fr` promet le nom français d'abord, « partout où un taxon s'affiche ». Cette grille rend la promesse vérifiable et donne une fin à la série : elle est finie quand chaque ligne est `conforme`, `latin assumé` ou `hors périmètre`. Règles d'affichage et fichier des noms : [`docs/conventions/noms-francais.md`](conventions/noms-francais.md).
>
> Constat du 2026-10-22 (story `backlog-noms-fr-3`), après les stories 0 à 2. Verdicts mis à jour par la story `backlog-noms-fr-4`, chaque ligne corrigée citant son commit. Garde de câblage : `src/lib/__tests__/nomsFrTaxonsCablage.test.ts`.

---

## Méthode

Leçon de `backlog-libelles-fr-filtres-taxo` : on inventorie une surface par son **rendu**, pas par l'import d'un traducteur (chercher qui appelle `translateTaxonLabel` ne trouve que les surfaces déjà traduites).

1. Chercher, dans `src/components/**`, `src/app/**` et les modules qui fabriquent des chaînes affichées (`src/lib/charts/**`, `src/lib/fiches/**`, `src/lib/especes/**`, `src/lib/export/**`, `src/utils/**`), toute chaîne rendue depuis `nom_valide`, `nomValide`, `nom_complet`, `lb_nom`, `lbNom`, `nom_vern`, `nomVern`, `famille`, `ordre`, `classe`, `phylum`, `regne`, `node.id`, `serie.id`, `serieId`, `layerId`, `datum.id`, `d.id`, `split('|')[0]`, `subject.primaire`, `nomZone`, `titre=`.
2. Chercher aussi les traducteurs (`translateTaxonLabel`, `libelleNoeudTaxo`, `infobulleNoeudTaxo`, `nomAffichableTaxon`, `nomFrancaisEspece`, `libelleValeurFiltre`, `getFilterDisplayValue`), les mises en forme (`italic`, `fontStyle`) et qui monte quoi (registres de représentations, adaptateurs de fiche, projections de `projeterTable`).
3. Pour chaque surface, **remonter la chaîne affichée jusqu'à sa source** (donnée brute, helper, dictionnaire) et la juger sur quatre taxons témoins : *Aves* (classe, « Oiseaux »), une famille absente du fichier (*Succineidae*, *Carabidae*), *Gonepteryx rhamni* (`nom_vern` « Citron (Le), Limon (Le), Piéride du Nerprun (La) », attendu « Citron »), une espèce sans `nom_vern` (*Xus yus*).

Les verdicts viennent du code, pas d'un contrôle visuel. Le contrôle à l'œil se fait en fin de story 4, grille en main.

**Garde à cliquet.** Tout fichier de `src/components/**` ou `src/app/**` qui lit `nom_vern`, `nomVern`, `nom_valide`, `nomValide`, `lb_nom` ou `lbNom` est rangé par la garde dans `CONFORMES`, `A_CORRIGER` ou `HORS_PERIMETRE` (ce dernier pour un fichier qui transporte le nom sans le calculer, avec sa raison). Un fichier neuf qui lit un nom fait rougir la CI tant qu'il n'a pas sa ligne ici, verdict établi par cette méthode.

**Verdicts.** `conforme` : la règle D-N1 est tenue (français principal, latin en second dans une infobulle ou une ligne de liste. Le français seul suffit pour un libellé posé sur un graphique, D4-1). `à corriger` : un latin affiché alors qu'un nom français existe, un `nom_vern` brut (la liste), un français sans latin là où le latin est attendu, un latin de rang supra en italique (D-N10). `latin assumé` : aucun nom français ne peut exister, ou la surface sert une donnée brute par contrat. `hors périmètre` : groupe INPN (déjà français), rang ou filtre sans taxon. **Une case vide veut dire « pas regardé », jamais « conforme ».**

## Synthèse

| Verdict | Story 3 (constat) | Après la story 4 |
|---|---|---|
| conforme | 25 | 107 |
| à corriger | 85 | 3 |
| latin assumé | 4 | 15 |
| hors périmètre | 10 | 12 |
| **total** | **124** | **137** |

Les 12 lignes ajoutées après le constat sont celles de la section G, relevées par la garde à cliquet : des routes qui servent un nom sans l'afficher. La 13e sépare le radar de fiche de la ligne des projections supra de la vue tableau, quand il est passé en latin assumé.

Les 85 lignes `à corriger` du constat avaient six causes (une ligne peut en porter deux). La story 4 les a corrigées par cause, en lots sur des fichiers disjoints :

| Cause | Lignes | Correction | Commit |
|---|---|---|---|
| **C1** Les constructeurs de graphiques passent le `lb_nom` latin comme `id` de série ou de nœud et la présentation l'affichait tel quel | 31 | chaque présentation nomme ses valeurs par `nomAffichableValeur` / `infobulleTaxon`. L'`id` reste latin (D-N2) | `06791993` (lot A) |
| **C2** `nom_vern` brut (la liste TaxRef) affiché comme nom d'espèce | 24 | `nomFrancaisEspece(cdRef, nomVern)` au rendu, latin en italique en second | `c319e763` (lot B), `06791993` |
| **C3** Latin mal placé : celui d'un rang supra en italique, ou absent d'une ligne de liste ou de suggestion (D-N11) | 12 | `nomAffichableTaxon(...)` : `secondaire` et `italique` | `4df3dbf2` (lot C), `c319e763` |
| **C4** Titre d'une fiche taxon supra en latin | 10 | nom français au titre, au partage, au plein écran. `nom_taxon` et les noms de fichier gardent le latin (AC5) | `4df3dbf2`, `3919308d` |
| **C5** Exports et vue tableau sans colonne française (D-N12, contrat C4) | 9 | colonne `nom_francais` en dernier dans les exports. « Nom français » à côté de sa dimension dans la vue tableau | `edbd3f25` (lot D), `3919308d` |
| **C6** Admin sans « Français (Latin) » (D-N13) | 3 | composant unique `NomTaxonAdmin` | `4b5f0168` |

**Reste** (3 lignes, typographie seule) : sur un libellé POSÉ (axe du Top espèces, axe terminal du Swarm, feuilles du treemap de fiche), le binôme d'une espèce sans nom français reste en romain : Nivo n'y rend qu'une chaîne, il faudrait un `renderTick` ou un composant de nœud. Les noms français y sont corrigés et les infobulles de ces graphiques sont conformes.

## Grille

`Story` : `4 (commit)` = corrigé par `backlog-noms-fr-4` dans ce commit. `reste` = encore à corriger. `—` = rien à faire. `dédiée` = défaut hors série, à porter par une story à part.

### A. Accueil territoire : les graphiques

| Surface | Fichier:ligne | Écrans | Ce qui s'affiche (Aves / famille absente / G. rhamni / sans nom) | Verdict | Preuve | Story |
|---|---|---|---|---|---|---|
| Arbre, mode territoire, libellés posés | `components/dashboards/TreeTaxonomique.tsx:492, 1399` | accueil territoire, export PNG | Aves / Succineidae | conforme | `<ResponsiveTree>` sans prop `label` : défaut Nivo `label:"id"`, `identity="name"` donne le `lb_nom` ; `libelleNoeudTaxo` n'est câblé qu'en mode espèce | 4 (`06791993`) |
| Arbre, mode espèce, libellés posés | `TreeTaxonomique.tsx:599-603` | accueil Espèce, admin | Oiseaux / Succineidae, romain | conforme | `libelleNoeudTaxo` | — |
| Arbre, infobulle (deux modes) | `TreeTaxonomique.tsx:1163-1168` ; `lib/especes/libelleTaxon.ts:109-120` | accueil territoire, accueil Espèce, admin | Oiseaux sous « Aves · classe » romain / Succineidae seul | conforme | `infobulleNoeudTaxo` → `nomAffichableTaxon`. Story 2 | — |
| Arbre, bouton retour du drill | `TreeTaxonomique.tsx:781` → `ZoneDashboards.tsx:365` | accueil territoire | « ← Chordata » | conforme | `drillPath` = noms latins (`findNodePath`) | 4 (`06791993`) |
| Treemap taxonomique, bouton retour | `dashboards/TreemapTaxonomique.tsx:75-77` | accueil territoire | « ← Animalia » | conforme | `vue.cibles[n-2].noeud.id` latin | 4 (`06791993`) |
| Bouton retour, Sankey et les graphiques de `useDrillBack` | `hooks/useDrillBack.ts:34` | accueil territoire | « ← Oiseaux » | conforme | `translateTaxonLabel(destination)` | — |
| Sankey, nœuds posés | `dashboards/presentation/SankeyPresentation.tsx:287` | accueil territoire, export PNG | Aves / Succineidae | conforme | `label={d => d.id}` ← `charts/construire/sankeyStatuts.ts:107` `species[niveau.champ]` | 4 (`06791993`) |
| Sankey, infobulles nœud et lien, étiquette tactile | `SankeyPresentation.tsx:184, 206, 230, 244, 247` | accueil territoire | « Aves », « Aves → VU », « Filtrer sur Aves et VU » | conforme | `node.id`, `source.id → target.id`, sans surtitre | 4 (`06791993`) |
| Bump familles, légende posée | `presentation/BumpFamillesPresentation.tsx:276` | accueil territoire, fiche taxon, export PNG, embed | Pieridae (et non Piéridés) / Succineidae | conforme | `{s.id}` ← `construire/famillesParAnnee.ts:96` `id: famille` | 4 (`06791993`) |
| Bump familles, infobulles et étiquette | `BumpFamillesPresentation.tsx:211, 235, 258` | idem | Pieridae seul | conforme | `String(serie.id)`, `label={famille}` | 4 (`06791993`) |
| Area bump, libellés de début et de fin | `presentation/AreaBumpFamillesPresentation.tsx:197-200` | accueil territoire, fiche taxon, export PNG | Pieridae / Succineidae | conforme | `startLabel`/`endLabel` = `serie.id` ← `famillesParAnnee.ts:116` | 4 (`06791993`) |
| Area bump, infobulle et étiquette | `AreaBumpFamillesPresentation.tsx:166, 217, 225` | accueil territoire, fiche taxon | Pieridae | conforme | `contenuDe` : `label: famille` | 4 (`06791993`) |
| Profil parallèle des familles, infobulle et étiquette | `dashboards/ParallelCoordinatesFamilles.tsx:154, 254, 263` | accueil territoire, embed | Pieridae / Succineidae | conforme | `raw.famille ?? d.id` ← `construire/profilFamilles.ts:83` | 4 (`06791993`) |
| Galaxie, infobulle et étiquette | `dashboards/NetworkGalaxie.tsx:197, 205, 222, 230` | accueil territoire, embed | nœud famille : Pieridae / Succineidae. Nœud groupe : français | conforme | `libelleNoeudGalaxie` (`construire/galaxie.ts:35-39`) rend le `lb_nom` | 4 (`06791993`) |
| Treemap taxonomique, libellés posés | `presentation/TreemapTaxonomiquePresentation.tsx:190, 192` | accueil territoire, export PNG, embed | Aves / Succineidae | à corriger | `id.split('|')[0]` ← `construire/treemapTaxo.ts:65` | reste : feuilles d’espèce sans nom en romain sur la fiche. Les noms sont corrigés par `06791993` |
| Treemap taxonomique, infobulle et bouton | `TreemapTaxonomiquePresentation.tsx:166, 200, 207` | accueil territoire, fiche taxon, embed | « Aves », « Filtrer et zoomer sur Aves » | conforme | même `split('|')[0]`, sans surtitre | 4 (`06791993`) |
| Sunburst taxonomique, infobulle et étiquette | `presentation/SunburstTaxonomiquePresentation.tsx:138, 146, 207` | accueil territoire, fiche taxon, embed | Aves / Succineidae | conforme | `id.split('|')[0]` ← `construire/sunburstTaxo.ts:69-71`. Aucun libellé posé (`enableArcLabels` faux) | 4 (`06791993`) |
| Marimekko, infobulle et étiquette | `presentation/MarimekkoGroupesStatutsPresentation.tsx:89, 112, 118` | accueil territoire | ordre et famille : Pieridae. Groupes : français | conforme | `bar.datum.id` ← `construire/marimekko.ts:76` | 4 (`06791993`) |
| Bulles des groupes, libellés posés | `presentation/GroupBubblePresentation.tsx:183` | accueil territoire, fiche taxon, export PNG, embed | ordre et famille en latin | conforme | `String(node.id)` ← `construire/groupes.ts:43` | 4 (`06791993`) |
| Bulles, infobulle et étiquette | `GroupBubblePresentation.tsx:153, 210` | idem | idem | conforme | `label: id` | 4 (`06791993`) |
| Camembert des groupes, libellés posés, infobulle | `presentation/PieGroupesPresentation.tsx:133, 162, 186, 189, 217` | accueil territoire, fiche taxon, export PNG | ordre et famille en latin | conforme | `label = d.label ?? d.id` ; `construire/pieGroupes.ts:38` ne pose pas de label | 4 (`06791993`) |
| Heatmap mois × groupe, axe et infobulle | `presentation/HeatmapMoisGroupePresentation.tsx:252, 274` | accueil territoire, fiche taxon, export PNG, embed | ordre et famille en latin | conforme | `rows[].id` ← `construire/heatmapGroupeMois.ts:74, 86` | 4 (`06791993`) |
| Évolution des groupes (stream), légende et infobulles | `presentation/GroupsEvolutionStreamPresentation.tsx:155, 242, 354, 366` | accueil territoire, fiche taxon, export PNG, embed | ordre et famille en latin | conforme | `keys` ← `construire/anneesParNiveau.ts:67, 78` | 4 (`06791993`) |
| Observations annuelles, légende et infobulle | `presentation/ObservationsAnnuellesBarPresentation.tsx:135, 158, 206, 272` | accueil territoire, fiche taxon, export PNG, embed | ordre et famille en latin | conforme | `dataFrom: 'keys'` ← `anneesParNiveau.ts:78`. Fiche : `fiches/annuelGroupeVentilation.ts:82` | 4 (`06791993`) |
| Richesse annuelle, légende et infobulle | `presentation/RichesseAnnuelleBarPresentation.tsx:134, 157, 198, 262` | idem | idem | conforme | `anneesParNiveau.ts:78` | 4 (`06791993`) |
| Top espèces, axe posé | `presentation/TopEspecesBarPresentation.tsx:145` | accueil territoire, fiche taxon, export PNG | « Citron (Le), Limon (Le),… » coupé à 25 car. / latin romain | à corriger | `construire/topEspeces.ts:75` `nomVern || nomValide`, `nom_vern` brut (`utils/dataJoiner.ts:269`) | reste : le binôme d’une espèce sans nom français est en romain sur l’axe (Nivo ne rend qu’une chaîne). Le nom français, lui, est corrigé par `06791993` |
| Top espèces, infobulle, étiquette, bouton | `TopEspecesBarPresentation.tsx:223, 238, 245, 248` | idem | liste brute sans latin. « Voir la fiche de Citron (Le), … » | conforme | `label={d.nomVern}` brut | 4 (`06791993`) |
| Swarm, axe X posé | `presentation/SwarmplotEspecesPresentation.tsx:247, 265` | accueil territoire, fiche taxon, export PNG, embed | ordre et famille en latin | à corriger | `groups` = `groupe` ← `construire/swarm.ts:58` | reste : même limite typographique au terminal de la fiche. Les noms sont corrigés par `06791993` |
| Swarm, infobulle | `SwarmplotEspecesPresentation.tsx:168, 171` | idem | « Gonepteryx rhamni » romain + « Nom vernaculaire : Citron (Le), … » | conforme | titre `nomValide`, contexte `nomVern` brut (`swarm.ts:59-60`) | 4 (`06791993`) |
| Nuage richesse × abondance, infobulle | `presentation/ScatterRichesseAbondancePresentation.tsx:181` | accueil territoire, fiche taxon, embed | Pieridae / Succineidae | conforme | `serieId` ← `construire/scatterFamilles.ts:47` | 4 (`06791993`) |
| Radar du territoire | `dashboards/RadarComparaison.tsx:71-72` | accueil territoire, embed | code du territoire, axes fixes | hors périmètre | aucun taxon | — |
| Cordes groupes × statuts | `presentation/ChordGroupesStatutsPresentation.tsx:221, 246` | accueil territoire, fiche taxon, embed | groupes INPN | hors périmètre | `construire/chordStatuts.ts:48-50` | — |
| Rose phénologique | `dashboards/RadialBarPhenologie.tsx:107-123` | accueil territoire | groupes INPN | hors périmètre | `species.groupe` | — |
| Accumulation, statuts, calendrier, découvertes, effort, entonnoir, KPI, phénologie, listes rouges, waffle | `charts/construire/accumulation.ts`, `bumpStatutsLR.ts`, `listesRouges.ts`, `waffleStatuts.ts`, `phenologie.ts`… | tous | catégories, statuts, années, mois | hors périmètre | aucun nom de taxon | — |

### B. Accueil territoire : listes, barres, carte

| Surface | Fichier:ligne | Écrans | Ce qui s'affiche | Verdict | Preuve | Story |
|---|---|---|---|---|---|---|
| Table des espèces | `components/SpeciesTable.tsx:254-272` | accueil territoire | *Gonepteryx rhamni (L., 1758)* en principal, colonne « Nom vernaculaire » brute / *Xus yus* et « - » | conforme | `dataJoiner.ts:266`, `api/territoires/taxonomie/route.ts:76` | 4 (`c319e763`) |
| Table des espèces, mention du règne filtré | `SpeciesTable.tsx:165` | accueil territoire | « Filtre : Animaux » | conforme | `libellesValeursFiltre` | — |
| Liste patrimoniale | `components/ListePatrimoniale.tsx:260, 549-551, 572` | accueil territoire | liste brute + *G. rhamni* / *Xus yus* en double | conforme | `nomVern: sp.nomVern || nomValide` | 4 (`c319e763`) |
| Recherche d'espèce, suggestions et écran de choix | `components/SpeciesAutocomplete.tsx:181-187` ; `useSourceEspeces.ts:28, 70-71` | accueil territoire | liste brute + *G. rhamni* / latin romain | conforme | `sp.nomVern || nomValide` | 4 (`c319e763`, `3919308d`) |
| Recherche d'espèce, déclencheur et pastilles | `SpeciesAutocomplete.tsx:120, 205` | accueil territoire | liste brute | conforme | même source | 4 (`c319e763`) |
| Barre de filtres, menus règne → famille | `components/FilterBar.tsx:503-575` ; `lib/filterConfig.ts:346-356` | accueil territoire | Oiseaux / Succineidae (latin entre parenthèses sur homonymie) | conforme | `libelleValeurFiltre` | — |
| Barre de filtres, pastilles supra | `FilterBar.tsx:396` | accueil territoire | Oiseaux | conforme | `libelleValeurFiltre` | — |
| Barre de filtres, pastille espèce | `FilterBar.tsx:380-387` | accueil territoire | liste brute | conforme | `sp.nomVern` | 4 (`c319e763`) |
| Compteur de filtres, espèce | `components/FilterCountBadge.tsx:399-405` | accueil territoire | liste brute | conforme | même source | 4 (`c319e763`) |
| Compteur de filtres, supra | `FilterCountBadge.tsx:411` | accueil territoire | Oiseaux | conforme | `getFilterDisplayValue` | — |
| Recherche unifiée, lignes et écran de choix | `components/RechercheTaxonUnifiee.tsx:265-275` ; `useSourceTaxoUnifie.ts:42-46, 101-104` | accueil territoire, accueil Espèce | Oiseaux, sous-ligne *Aves · dans Chordés* en italique | conforme | `secondaireTaxo` rendu `italic` | 4 (`4df3dbf2`) |
| Panneau des points de la carte | `components/carte/ObsPointTooltip.tsx:371-378` | carte | liste brute + *G. rhamni* / *Xus yus* en double | conforme | `COALESCE(nom_vern, lb_nom)` (`api/territoires/points/route.ts:209`, `sensibilite/lectureObservations.ts:207-208`) | 4 (`c319e763`) |
| Recherche du choroplèthe, lignes | `components/ChoroplethTaxoSearch.tsx:443-444` | carte, admin | Oiseaux sous *Amphibia* romain. Espèce sans nom : latin principal en **romain** | conforme | le titre ne porte pas `italique` pour une espèce sans nom | 4 (`4df3dbf2`, `3919308d`) |
| Pastille, légende, « Affiner dans » du choroplèthe | `ChoroplethTaxoSearch.tsx:106, 138` ; `ChoroplethLegend.tsx:181` ; `lib/choroplethNoms.ts:70-72` | carte | Amphibiens (lien ancien compris) | conforme | `libelleFiltreChoroplethe`. Story 2 | — |
| Carte d'accueil, menu latéral | `components/Sidebar.tsx` ; `components/Map.tsx` | carte | aucun nom de taxon | hors périmètre | zones seulement | — |

### C. Accueil Espèce

| Surface | Fichier:ligne | Écrans | Ce qui s'affiche | Verdict | Preuve | Story |
|---|---|---|---|---|---|---|
| Mosaïque, rayonnement, empilement, couronne : libellés posés | `dashboards/representations/TreemapChart.tsx:124, 289` ; `SunburstChart.tsx:134, 309` ; `PartitionChart.tsx:126, 337` ; `RadialTreeChart.tsx:334, 683, 716` | accueil Espèce, admin | Oiseaux / Succineidae | conforme | `libelleNoeudTaxo` | — |
| Infobulle partagée des représentations (dont Galaxie) | `representations/RepresentationTooltip.tsx:69-71, 86-88, 101` ; `representations/GalaxieRepresentation.tsx:172-181` | accueil Espèce, admin | surtitre *Aves* **en italique**, sans rang, au-dessus d'« Oiseaux » | conforme | `fontStyle:'italic'` sans regarder le rang (D4-5) | 4 (`4df3dbf2`) |
| Tableau `TaxoTreeTable`, ligne visible | `representations/TaxoTreeTable.tsx:350` | accueil Espèce, admin | « Oiseaux · Classe · n » sans latin | conforme | `libelleNoeudTaxo` seul. Ligne de liste ⇒ latin en sous-ligne (D-N11) | 4 (`4df3dbf2`) |
| Tableau, nom accessible | `TaxoTreeTable.tsx:74-78` | accueil Espèce | « Oiseaux, Aves, Classe, … » | conforme | `fr === lbNom ? fr : fr, lbNom` | — |
| Carte d'espèce, titre et sous-ligne | `components/especes/CardEspece.tsx:100-110, 195-202` | accueil Espèce | liste brute en titre, latin italique / latin **romain** en titre | conforme | `espece.nom_vern?.trim()` brut (`catalogueSql.ts:137`) | 4 (`c319e763`) |
| Carte d'espèce, noms accessibles | `CardEspece.tsx:157, 188, 241` | accueil Espèce | liste brute | conforme | même `titre` brut | 4 (`c319e763`) |
| Carte d'espèce, « anciennement » | `CardEspece.tsx:213` | accueil Espèce | *synonyme* en italique | conforme | synonyme latin d'espèce | — |
| Bloc de périmètre supra | `especes/Zone5Especes.tsx:619, 690-701` | accueil Espèce | « Classe · Oiseaux », sous-ligne *Aves* en italique | conforme | sous-ligne `italic` | 4 (`c319e763`) |
| Bloc de périmètre, `title` et lien de fiche | `Zone5Especes.tsx:644, 731` | accueil Espèce | « Ouvrir la fiche de Aves » | conforme | `perimetreSupra.nom` latin | 4 (`c319e763`) |
| Panneau de description, en-tête | `especes/PanneauDescription.tsx:219-231, 496-501` | accueil Espèce | supra : *Aves* en italique. Espèce : liste brute, latin en titre romain sans nom | conforme | `e.nom_vern?.trim()` brut. Latin supra `italic` | 4 (`c319e763`) |
| Panneau de description, « Sa classe, les … » | `PanneauDescription.tsx:131-135, 420` | accueil Espèce | « Sa classe, les Oiseaux » | conforme | `translateTaxonLabel` | — |
| Panneau de description, puces d'ancêtres | `PanneauDescription.tsx:557, 565` | accueil Espèce | Oiseaux, latin dans le `title` | conforme | `translateTaxonLabel` | — |
| Fil d'Ariane, gabarit large | `especes/BreadcrumbTaxonomique.tsx:24-27, 100-131` | accueil Espèce | « Oiseaux · *Aves* » italique. Espèce courante « Gonepteryx rhamni » romain | conforme | `translateTaxonLabel(nom_valide)` rend le latin d'une espèce. Latin supra `italic` | 4 (`c319e763`) |
| Fil d'Ariane replié | `BreadcrumbTaxonomique.tsx:145-170` | accueil Espèce | espèce courante en latin | conforme | même source | 4 (`c319e763`) |
| Fil de retour du cadre | `especes/CadreTaxonInline.tsx:257-263` | accueil Espèce | « ← Oiseaux » | conforme | `translateTaxonLabel(parent.nom)` | — |
| Carrousel des espèces filles, légende | `especes/EnfantsPhotoCarousel.tsx:69-90` | accueil Espèce, fiche taxon | liste brute + *G. rhamni* | conforme | `lib/taxonEnfantsMedia.ts:128` `COALESCE(NULLIF(nom_vern,''), nom_valide)` | 4 (`c319e763`) |
| Carrousel des espèces filles, alt et aria | `EnfantsPhotoCarousel.tsx:78, 168-173` | idem | alt latin. Aria liste brute | conforme | `nomValide`, `displayName` brut | 4 (`c319e763`) |
| Carrousel photo du cadre, alt et aria | `CadreTaxonInline.tsx:435, 485` → `especes/PhotoCarousel.tsx:179, 193-198` | accueil Espèce | « Photos de Gonepteryx rhamni » | conforme | `translateTaxonLabel` sur un latin d'espèce | 4 (`c319e763`) |
| Espèces descendantes du cadre | `fiche-taxon/sections/TaxonEspecesTable.tsx:119-124, 420-423, 496-499` | accueil Espèce, fiche taxon | liste brute, latin absent au bureau, doublé sur mobile pour une espèce sans nom | conforme | `displayName = nom_vern || nom_valide` | 4 (`c319e763`) |
| Pastilles de sous-espèces | `fiche-taxon/sections/PastillesSousEspeces.tsx:59-67` | accueil Espèce, fiche espèce | « Citron » + *G. rhamni* | conforme | `nomFrancaisEspece`. Story 1 | — |
| Champ à suggestions d'un rang, options | `especes/ChampRangSuggestions.tsx:164` ; `lib/especes/catalogueDerivation.ts:245-248` | accueil Espèce | « Oiseaux (n) » sans latin | conforme | `libelleValeurFiltre` seul. Ligne de suggestion ⇒ latin en sous-ligne (D-N11) | 4 (`4df3dbf2`) |
| Champ à suggestions, puces posées | `ChampRangSuggestions.tsx:190-204` | accueil Espèce | « Oiseaux × » | conforme | `libelleDe` → français | — |
| Champ à suggestions en feuille plein écran | `especes/LigneSuggestionsEspeces.tsx:57` | accueil Espèce | « Oiseaux » sans `detail` | conforme | `options: { label }` sans `detail` | 4 (`4df3dbf2`) |
| Puces des filtres actifs | `especes/FiltresPanel.tsx:239-254` | accueil Espèce | « Classe: Oiseaux » | conforme | `getFilterDisplayValue` | — |
| Données et adaptateurs (`catalogueSql`, `catalogueCompact`, `buildTaxoTree`, `galaxieAdapter`, `labelFit`…) | `lib/especes/*.ts` ; `components/dashboards/representations/types.ts:65` | aucun rendu | `lb_nom`, `nom_vern` bruts | latin assumé | donnée brute par contrat (D-N2), traduite au rendu | — |
| Chrome de page (titres, KPI, sélecteur de représentation, filtres de statuts et de lieux) | `app/especes/EspecesPageClient.tsx`, `RepresentationSwitch.tsx`, `RaccourcisEspeces.tsx` | accueil Espèce | aucun nom de taxon | hors périmètre | | — |

### D. Fiches espèce et taxon

| Surface | Fichier:ligne | Écrans | Ce qui s'affiche | Verdict | Preuve | Story |
|---|---|---|---|---|---|---|
| H1 et surtitre de la fiche espèce | `fiche-taxon/sections/EspeceIdentite.tsx:51-82` | fiche espèce | « Citron », *G. rhamni (L., 1758)* en surtitre, « Aussi appelé : Limon, Piéride du Nerprun » / *Xus yus* | conforme | `nomFrancaisEspece`. Story 1 | — |
| `<title>` de la fiche espèce | `app/espece/[cd_ref]/page.tsx:81` | fiche espèce | « Citron — {site} » | conforme | `nomFrancaisEspece` | — |
| Description SEO de la fiche espèce | `app/espece/[cd_ref]/page.tsx:79` | fiche espèce | « Fiche espèce — Gonepteryx rhamni (cd_ref …) » | conforme | `identite.nomValide` seul | 4 (`4df3dbf2`) |
| Écran de chargement espèce, titre de partage, cartouche PNG, aria de la carte | `FicheEspeceContent.tsx:225-227, 384` ; `FicheEspeceExplorable.tsx:198` ; `createFicheChartActionsHost.ts:67-69` ; `sections/EspeceMap.tsx:264-266` ; `sections/EspeceCarteOccurrenceSection.tsx:86-87` | fiche espèce, export | « Citron », « Espèce : Citron (Gonepteryx rhamni) » | conforme | `nomFrancaisEspece`. Story 1 | — |
| Titre plein écran d'un graphique | `FicheCrossFilterBinding.tsx:165` ; `FicheTaxonCrossFilterBinding.tsx:385` → `FicheCrossFilterBindingBase.tsx:581` → `export/ChartFullscreenDialog.tsx:90` | fiche espèce, fiche taxon | « {graphe} — Aves », « — Gonepteryx rhamni » | conforme | `nomZone = subject.primaire = lbNom` | 4 (`4df3dbf2`) |
| Fil d'Ariane des fiches | `sections/FilArianeTaxonomique.tsx:126-131` | fiche espèce, fiche taxon | « Oiseaux » avec *Aves* italique | conforme | sous-ligne latine supra `italic` | 4 (`4df3dbf2`) |
| Capsule « Le saviez-vous », fait hérité | `CapsuleSavoir.tsx:61-67`. Routes `api/especes/[cd_ref]/fait` et `api/taxons/[rang]/[cd_ref]/fait` | fiche espèce, fiche taxon | « Chez les oiseaux » si TaxRef a un `nom_vern` supra, sinon le latin | conforme | `firstVernacular(nom_vern TaxRef)` pour un rang supra : lecture du `nom_vern` supra à l'exécution, contraire à D-N7 | 4 (`4df3dbf2`) |
| État vide filtré | `FicheEtatVide.tsx:56` | fiche espèce, fiche taxon | « Aucune observation de *Aves* » | conforme | `<em>{nom_complet ou lbNom}</em>` | 4 (`4df3dbf2`, `3919308d`) |
| Données limitées | `sections/DonneesLimitees.tsx:96-111` | fiche espèce, fiche taxon | « de la classe *Aves* », « *Gonepteryx rhamni (L., 1758)* ne dispose que… » | conforme | `nomScientifique` / `lbNom` | 4 (`4df3dbf2`, `3919308d`) |
| aria de la carte supra | `FicheTaxonSupraExplorable.tsx:505` | fiche taxon | « Carte de densité de classe Aves » | conforme | `lbNom` brut | 4 (`4df3dbf2`) |
| Galerie photos, alt et aria | `especes/FicheEnQuelquesMotsDuo.tsx:166, 219` → `PhotoCarousel.tsx` | fiche espèce, fiche taxon | « Photo de Aves » | conforme | `taxonName = nomScientifique` | 4 (`c319e763`, `3919308d`) |
| H1 de la fiche supra | `sections/EspeceIdentite.tsx:153-158` | fiche taxon | « Oiseaux » seul / « Succineidae » | conforme | `translateTaxonLabel(lbNom)` sans latin en second. Le latin n'est qu'au fil d'Ariane, que l'admin peut déplacer | 4 (`4df3dbf2`) |
| `<title>` et description de la fiche supra | `app/taxon/[rang]/[id]/page.tsx:60-61` | fiche taxon | « Aves — Classe — {site} » | conforme | `identite.lbNom` brut | 4 (`4df3dbf2`) |
| Écran de chargement supra | `FicheTaxonSupraContent.tsx:229` → `lib/taxonRang.ts:84-87` | fiche taxon | « Classe : Oiseaux » | conforme | `sujetTaxon` → `translateTaxonLabel` | — |
| Titre de partage supra (réseaux, `navigator.share`, citation, modale) | `FicheTaxonSupraContent.tsx:284` → `FicheActionsBar.tsx:151, 305, 319` ; `PartagerTab.tsx:241, 267, 284` | fiche taxon, export | « Aves » | conforme | `titre={lbNom}` | 4 (`3919308d`) |
| Cartouche PNG supra | `FicheTaxonCrossFilterBinding.tsx:392-394` → `createFicheChartActionsHost.ts:57-63` | fiche taxon, export | « Classe : Oiseaux », sans latin | conforme | la ligne espèce porte le latin entre parenthèses, la ligne supra non | 4 (`4df3dbf2`) |
| Sous-groupes (descente) | `sections/FicheSousGroupesDescente.tsx:103-105` | fiche taxon | « Oiseaux » avec *Aves* italique | conforme | latin supra `italic` | 4 (`4df3dbf2`) |
| « Affiner sous ce rang » | `sections/FicheAffinerSousTaxon.tsx:65, 69, 89` | fiche taxon | « Toute la classe (Aves) », pilules d'ordres latines, valeur active *Succineidae* italique | conforme | `lbNom` et `subgroups` bruts | 4 (`4df3dbf2`) |
| Pilule de remontée du drill | `hooks/useFicheDrillBack.ts:82` → `sections/DrillPilule.tsx:46` | fiche taxon | « ← Oiseaux » | conforme | `translateTaxonLabel` | — |
| Pastille « Taxon » des filtres de fiche, résumé PNG, vue tableau | `lib/fiches/pastillesFiltresFiche.ts:105-106, 120` → `FicheFiltres.tsx:625-627`, `FicheCrossFilterBindingBase.tsx:373, 387-388` | fiche taxon, export | « Taxon : Accipitridae », « Taxon : Gonepteryx rhamni » | conforme | `valeur: v` brute. La story des filtres n'a traité que le territoire | 4 (`4df3dbf2`) |
| Badge entonnoir des cartes de fiche (axe taxo) | `lib/fiches/ficheChipAxes.ts:363-368` → `FicheChipBadge.tsx:51-60` | fiche taxon | « Accipitridae », « Gonepteryx rhamni » | conforme | `sub.join(', ')` brut | 4 (`4df3dbf2`) |
| Graphiques de la fiche taxon (top espèces, swarm, treemap, sunburst, bump, area bump, scatter, radar, bulles, camembert, flux, heatmap au drill) | `lib/fiches/crossFilterDerive.ts:202, 322, 843-869, 964` ; `heavyChartTransforms.ts:351, 361` ; `ficheChartAdapters.ts:587` ; `FicheTaxonCrossFilterBinding.tsx:895, 939, 1054, 1292` | fiche taxon | familles et ordres latins. Feuilles d'espèce en latin romain. `nom_vern` brut | conforme | mêmes présentations que la grille A, alimentées en latin ou en `nom_vern` brut | 4 (`06791993`). Même reste typographique que les libellés posés de la grille A |
| Cordes, Sankey, waffle, listes rouges de la fiche | `lib/fiches/heavyChartTransforms.ts:96-236` | fiche taxon | groupes INPN, catégories UICN | hors périmètre | | — |
| À propos, détail des statuts, panneaux de la carte de fiche | `sections/TaxonAPropos.tsx:47` ; `BlocStatutsEspece.tsx:183-186` ; `EspeceMap.tsx:900-915` | fiches | aucun nom de taxon rendu | hors périmètre | | — |

### E. Exports, vue tableau, partage

| Surface | Fichier:ligne | Écrans | Ce qui s'affiche | Verdict | Preuve | Story |
|---|---|---|---|---|---|---|
| CSV territoire, aucune colonne française finale | `utils/dataExport.ts:129-141, 173, 191-204` | export | `nom_valide` seul. Dernière colonne `décembre` | conforme | pas de `nom_francais` (D-N12) | 4 (`edbd3f25`) |
| CSV territoire, colonne `nom_vern` | `dataExport.ts:136, 198` | export | liste brute | latin assumé | donnée brute par contrat (D-N12) | — |
| CSV territoire, colonnes `famille`, `classe`, `ordre` | `dataExport.ts:138-140, 200-202` | export | Aves, Pieridae | latin assumé | valeurs de référence. D-N12 n'ajoute qu'une colonne, celle du nom de l'espèce | — |
| XLSX territoire | `dataExport.ts:252, 266-279` | export | même chose que le CSV | conforme | mêmes en-têtes | 4 (`edbd3f25`) |
| Nom de fichier CSV, XLSX | `dataExport.ts:43-44, 61-73` | export | `…_pieridae` | latin assumé | slug de la valeur latine. D-N2 interdit de le changer | — |
| CSV « Liste des espèces » | `lib/statDataExtractors.ts:148-158` | export | nom scientifique, `nom_vern` brut, famille latine | conforme | aucune colonne française en dernier | 4 (`edbd3f25`) |
| CSV « Liste patrimoniale » | `statDataExtractors.ts:103-111, 126-131` | export | idem | conforme | idem | 4 (`edbd3f25`) |
| CSV de répartition d'une fiche (`nom_taxon`) | `lib/fiches/ficheRepartitionCsv.ts:38-47, 102-104, 111` ; `components/share/FicheShareContext.tsx:84, 157` | export | espèce : « Citron » (le latin disparaît). Supra : « Aves » | conforme | une colonne mélange le français et le latin | 4 (`edbd3f25`, `3919308d`) |
| GPKG territoire, table `especes` | `lib/gpkgBuilder.ts:177-193` | export | `nom_vern` brut, pas de « Citron » | conforme | pas de colonne française finale | 4 (`edbd3f25`) |
| GPKG des mailles d'une espèce ou d'un taxon supra | `api/especes/[cd_ref]/gpkg/route.ts:94-98` ; `api/taxons/[rang]/[cd_ref]/gpkg/route.ts:94-98` | export | supra : `nom_valide`=Aves, `nom_vern`=null | conforme | « Oiseaux » n'est écrit nulle part | 4 (`edbd3f25`) |
| Vue tableau d'arbre (treemap, sunburst, arbre), territoire | `lib/charts/projeterTable.ts:783-801` | accueil territoire, export | « Classe : Aves » + « Nom français : Oiseaux » | conforme | contrat C4 appliqué | — |
| Vue tableau d'arbre de la fiche, feuille espèce | `projeterTable.ts:789-791` ; `heavyChartTransforms.ts:360` | fiche taxon, export | « Nom français » = liste brute | conforme | `str(l.noeud.nomVern)` au lieu de `nomFrancaisEspece` | 4 (`edbd3f25`) |
| Vue tableau : barres annuelles, camembert, heatmap, marimekko, Sankey, bump, scatter, parallèle, galaxie | `projeterTable.ts:193-233, 356-383, 425-441, 450-477, 485-495, 502-528, 547-554, 563-598, 605-623` | accueil territoire, fiche taxon, export, PDF | valeurs supra latines, sans colonne « Nom français » | conforme | contrat C4 non appliqué hors du tabulateur d'arbre | 4 (`edbd3f25`). Sankey et réseau : origine et cible nommées, en-têtes par rang (revue, suite Sankey) |
| Vue tableau : radar de fiche (familles en colonnes) | `projeterTable.ts` (`projectRadar`) | fiche taxon, export | en-têtes de familles latins, aucune ligne de noms | latin assumé | décision du 2026-10-22 : une ligne « Nom français » parmi les axes n'est pas une donnée. Le nom français vit dans l'infobulle et la légende du radar | 4 (revue, suite radar) |
| Vue tableau : top espèces, swarm | `projeterTable.ts:250-258, 534-541` | idem | liste brute. Latin dans les deux colonnes pour une espèce sans nom | conforme | `topEspeces.ts:72`, `crossFilterDerive.ts:961` | 4 (`edbd3f25`) |
| Vue tableau : chord, Sankey de fiche, radar territoire, séries temporelles | `projeterTable.ts:239-246, 274-328, 393-421, 633-658, 810-823` | tous | groupes INPN, territoire, séries | hors périmètre | | — |
| CSV d'un graphique de fiche, ligne de métadonnées | `utils/chartDataExport.ts:55` ← `FicheCrossFilterBindingBase.tsx:555` | export | « Territoire: Aves » | conforme | `subject.primaire = lbNom` | 4 (`3919308d`) |
| PDF Fiche synthèse, top 5 | `components/export/SynthesePDFDocument.tsx:394-405` ; `lib/export/territoireShareStats.ts:119` | export | latin en tête, `nom_vern` brut à côté | conforme |  | 4 (`edbd3f25`) |
| PDF Fiche terrain A5, top du mois | `TerrainA5PDFDocument.tsx:336-345` ; `territoireShareStats.ts:231` | export | idem | conforme |  | 4 (`edbd3f25`) |
| Pastilles de filtre de rang (partage, PDF, embed, ligne « Filtres » du CSV et du PNG) | `utils/shareExportHelpers.ts:202-203` ; `PDFDocument.tsx:235-241` ; `EmbedChartClient.tsx:64-69` ; `utils/filterHelpers.ts:203-232` | export, embed | « Classe : Oiseaux » | conforme | `libellesValeursFiltre` | — |
| Pastille et résumé « Taxon » d'une fiche (axe `taxo`) | `shareExportHelpers.ts:189` ; `ShareExportModal.tsx:1047-1049` ; `lib/fiches/ficheShareWorld.ts:163, 196-201` | export | « Taxon : Pieridae » | conforme | `taxo` absent de `CLES_VALEURS_LATINES` | 4 (`edbd3f25`) |

### F. Admin

| Surface | Fichier:ligne | Écrans | Ce qui s'affiche | Verdict | Preuve | Story |
|---|---|---|---|---|---|---|
| Périmètre, règnes affichés et « Retiré de l'affichage » | `components/admin/PerimetreAccueilClient.tsx:598, 624` | admin | « Animalia », « Plantae » | conforme | `r.regne` brut. D-N13 veut « Animaux (Animalia) » | 4 (`4b5f0168`) |
| Analytics, espèce vedette et phrase copiable | `app/admin/analytics/AnalyticsPageClient.tsx:269-270, 306-311` ; `lib/analytics/phrase.ts:124-133` ; `api/admin/analytics/route.ts:123-131` | admin | liste brute tronquée, sans latin | conforme | `nom_vern` brut | 4 (`4b5f0168`) |
| Carte d'accueil, aperçu et avertissement du filtre par défaut | `app/admin/territoires/carte-accueil/CarteAccueilPanel.tsx:571, 598`. Pastille `ChoroplethTaxoSearch.tsx:103` | admin | « Oiseaux » seul. « Aves » pour un défaut posé avant la story 2 | conforme | n'appelle pas `libelleFiltreChoroplethe`. Pas de latin en admin | 4 (`4b5f0168`) |
| Carte d'accueil, suggestions de recherche | `CarteAccueilPanel.tsx:563-568` ; `components/useSourceChoroplethTaxo.ts` | admin | « Oiseaux » sous *Aves* | conforme | même composant que la carte. Story 2 | — |
| Niveaux de filtre, `_graphiques`, rang minimal, densité de l'arbre, familles de statuts | `CarteAccueilPanel.tsx:477` ; `app/admin/_graphiques/*` ; `SortableToggleList.tsx:658` ; `ArbreVivantComposer.tsx:827-829` ; `FicheEspecePanel.tsx:585-591` | admin | rangs, stats, familles de statuts | hors périmètre | aucun taxon (D-N13) | — |

### G. Routes qui servent un nom sans le calculer

Relevé de la garde à cliquet (suite NF-5 de la revue) : ces routes lisent un champ de nom, aucune n'affiche rien. La donnée part brute (D-N2) et le fichier cité en preuve la nomme au rendu.

| Surface | Fichier:ligne | Écrans | Ce qui s'affiche | Verdict | Preuve | Story |
|---|---|---|---|---|---|---|
| Périmètre d'une fiche taxon supra | `api/taxons/[rang]/[cd_ref]/journalier/route.ts:76, 132` ; `api/taxons/[rang]/[cd_ref]/mailles/route.ts:94` ; `api/taxons/[rang]/[cd_ref]/observations-filtrables/route.ts:67` ; `api/taxons/[rang]/[cd_ref]/points/route.ts:86` ; `api/taxons/[rang]/[cd_ref]/stats/route.ts:199, 213, 250` ; `api/taxons/[rang]/[cd_ref]/statuts/route.ts:104` ; `api/taxons/[rang]/[cd_ref]/structure/route.ts:84` ; `api/taxons/[rang]/[cd_ref]/territoires/route.ts:66` | aucun rendu | aucun nom renvoyé | hors périmètre | `getTaxonLbNom(cd_ref)` sert de paramètre `$1` à `perimetreSupra` et aux journaux serveur | — |
| Sous-groupes d'un taxon supra | `api/taxons/[rang]/[cd_ref]/enfants/route.ts:131-134, 188-195` | aucun rendu | noms latins des enfants (`b.nom`) | latin assumé | nommés au rendu par `FicheSousGroupesDescente.tsx` et `taxonEnfantsMedia.ts` | — |
| Espèces d'un taxon supra | `api/taxons/[rang]/[cd_ref]/especes/route.ts:70-77` | aucun rendu | lignes d'espèces brutes | latin assumé | nommées au rendu par `TaxonEspecesTable.tsx` | — |
| Observations distinctes d'une fiche | `api/especes/[cd_ref]/obs-distinctes/route.ts:90` ; `api/taxons/[rang]/[cd_ref]/obs-distinctes/route.ts:112` | aucun rendu | `nom_valide`, `nom_vern` bruts par taxon | latin assumé | nommés par `crossFilterDerive.ts` et les présentations de la fiche | — |
| Identité d'une espèce | `api/especes/[cd_ref]/identite/route.ts:49-51` | aucun rendu | `lb_nom`, `nom_vern` bruts | latin assumé | nommée par `FicheEspeceExplorable.tsx` (`nomFrancaisEspece`) | — |
| Sous-espèces d'une espèce | `api/especes/[cd_ref]/sous-especes/route.ts:65-66` | aucun rendu | `nom_valide`, `nom_vern` bruts | latin assumé | nommées par `PastillesSousEspeces.tsx` | — |
| Catalogue de l'accueil Espèce | `api/especes/catalogue/route.ts:210-211` | aucun rendu | `nom_valide`, `nom_vern` bruts | latin assumé | nommé par `CardEspece.tsx`, `Zone5Especes.tsx`, `LigneSuggestionsEspeces.tsx` | — |
| Recherche par ancien nom | `api/especes/anciens-noms/route.ts:67-74` | accueil Espèce | un synonyme TaxRef (`lb_nom` d'un `cd_nom` non valide) | latin assumé | aucun nom français ne peut exister pour un synonyme. `nom_valide` et `nom_vern` ne servent qu'au filtre | — |
| Suggestions du choroplèthe | `api/choropleth/suggestions/route.ts:116-117` | aucun rendu | `label` latin, `vern` brut | latin assumé | nommées par `ligneSuggestionChoroplethe` (`lib/choroplethNoms.ts`) | — |
| Taxonomie d'un territoire | `api/territoires/taxonomie/route.ts:77-79` | aucun rendu | `Nom Valide`, `Nom Vern` bruts | latin assumé | nommée par `SpeciesTable.tsx` via `dataJoiner.ts` | — |
| GPKG d'un territoire | `api/territoires/gpkg/route.ts:115-116` | aucun rendu | `nom_valide`, `nom_vern` bruts | latin assumé | colonne `nom_francais` écrite par `gpkgBuilder.ts` | — |
| Espèces d'une famille | `api/territoires/taxo-groups/route.ts:97-106` | aucun rendu | `nom_valide` brut | hors périmètre | aucun appelant dans `src/` (seul le bouchon e2e la sert) | — |

## Hors série : relevés au passage

Défauts réels qui ne relèvent pas de la règle du nom français. Chacun appelle une story à part.

| Défaut | Où | Effet |
|---|---|---|
| ~~Le jeton « Inconnu » revient dans l'infobulle des représentations~~ | `RepresentationTooltip.tsx:101` | **corrigé** par `4df3dbf2` (le titre rend le libellé du bucket), avec son test |
| Le jeton « Inconnu » est affiché tel quel par les graphiques de familles et de niveaux (l'arbre en mode territoire le remplace depuis `06791993`) | `famillesParAnnee.ts:39`, `galaxie.ts:79`, `profilFamilles.ts:63`, `scatterFamilles.ts:35`, `treemapTaxo.ts:30`, `niveauTaxonomique.ts:60`, `heavyChartTransforms.ts:110, 162` | seul l'arbre dit « Famille non renseignée » |
| Le filtre « Espèce » sort en `cd_ref` | résumés exportés (`filterHelpers.ts:203-232`, `shareExportHelpers.ts:202-204`, `PDFDocument.tsx:235-241`, `EmbedChartClient.tsx:64-69`). Badge du bandeau KPI « Espèce : 54383 » (`TerritoireKpiBandeau.tsx:81`) | un nombre à la place d'un nom |
| ~~Tris couplés à l'affichage~~ | `lib/especes/triListeEspeces.ts:128-130` (tri sur `nom_vern` brut). `flattenTaxoTree.ts:101` (tri `alpha` sur le latin, la ligne montre le français). Colonne « Espèce » de `SpeciesTable.tsx` (latin) et de `ListePatrimoniale.tsx` (`nom_vern` brut) | **corrigé** par la suite « tris » de la story 4 (`comparerNomsAffiches`, le nom affiché puis le latin), avec ses tests |
| Contrat C4 muet sur le nom d'une espèce | `docs/tables/contrat-vue-tableau.md:20` | dit « Nom scientifique » + « Nom vernaculaire », ignore `nomFrancaisEspece` et la dernière colonne de D-N12 |
| Périmètre de règnes absent des suggestions du choroplèthe | `api/choropleth/suggestions/route.ts` | règle du [périmètre de règnes](admin-config/perimetre-regnes.md) non appliquée, avant comme après la série |
| Code mort | `translateTaxonLabel` importé sans usage dans `TreemapChart.tsx:15`, `SunburstChart.tsx:16`, `PartitionChart.tsx:15`, `RadialTreeChart.tsx:16` | |
