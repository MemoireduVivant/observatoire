// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Source UNIQUE des axes RÉACTIFS par carte de fiche + calcul des détails du chip
 * « entonnoir » (story prep-postepic16-5, P7 / Étape 0 ; revisité story 18-8 — analogue
 * fiche de `STATS_REGISTRY[key].affectedByFilters` côté territoire).
 *
 * PUR, zéro I/O, zéro React (importable par le câblage `FichePromotedChartCard` ET par
 * le test de parité Étape 0). Le mappage axe→action de RETRAIT vit côté câblage
 * (`FichePromotedChartCard`, où le store fiche est disponible) — ici on ne décrit QUE
 * « quels axes RÉAGISSENT sur quelle carte, et avec quelle NATURE » et « comment se
 * libelle un axe actif ».
 *
 * PRINCIPE (story 18-8 — l'invariant 18-4 « chip ⟺ re-dérivation » est ABROGÉ) : une carte
 * expose le chip pour TOUT axe X **qui réagit à un changement de X**, que cette réaction
 * RE-DÉRIVE ses chiffres (`nature: 'filtre'`) OU se contente de SURLIGNER (`nature:
 * 'surlignage'` — anneau/ligne active sans re-dériver). Le compteur du chip SOMME les deux.
 * Vérité-terrain = bindings (`FicheCrossFilterBinding` / `FicheTaxonCrossFilterBinding`) +
 * `selectors.ts`, confirmée carte par carte (table `FICHE_STAT_AXIS_NATURE`) :
 *
 *  - `phenologie` / `radialBarPheno` : `phenoData = phenoFromRows(filterRowsExcludingAxis(
 *    base, filters, 'mois'))` (cf. `FicheCrossFilterBindingBase`). SEUL l'axe `mois`
 *    (`temporal`) est neutralisé du filtrage : il SURLIGNE la courbe (`moisSelection`) sans
 *    re-dériver ⇒ **`temporal: 'surlignage'`** (18-8 : désormais EXPOSÉ et retirable, alors
 *    qu'il était muet en 18-4). TOUS les autres axes restent appliqués par `filterRows`, dont
 *    la BORNE `annee` ET le SET `anneeSelect` ⇒ **`'filtre'`** (geographic/annee/anneeSelect +
 *    grain-ligne taxo/LR/réglo via `grainPheno`, 17-5).
 *  - `observationsAnnuelles` / `fiche.accumulationObs` / `richesseAnnuelle` : l'axe ANNÉE est
 *    traité en DEUX étages (contrat P14). La BORNE `annee` re-dérive (CLIPPE l'axe X via
 *    `clipAnnuelByYear`) ⇒ **`'filtre'`** ; le SET `anneeSelect` est l'axe PROPRE du chart,
 *    EXCLU de la re-dérivation (`filterRowsExcludingYearSelection`) et seulement SURLIGNÉ
 *    (`anneeHighlightValue`) ⇒ **`'surlignage'`** (18-8 : honnête — il était déclaré « pour
 *    parité » en 18-4, le modèle `nature` le rend exact sans perdre l'affichage). Le reste
 *    (lieu/mois/borne + grain-ligne) re-dérive ⇒ **`'filtre'`**.
 *  - `listesRouges` / `statutsReglementaires` : `statutsDerive → statutsFromRows → filterRows`
 *    SANS exclusion d'axe ⇒ TOUS les axes actifs RE-DÉRIVENT (y compris `anneeSelect`) ⇒
 *    **`'filtre'`** partout. Pas de surlignage (cartes `readOnlyHint`).
 *  - story 18-15 — LES 6 CUBES + KPI + CARTE sont DÉSORMAIS dans la table (dernier lot du champ `chip`
 *    du contrat de parité, `ficheParityContract`). Chacun ne déclare QUE les axes qui le concernent
 *    RÉELLEMENT (honnêteté maintenue, anti-mensonge inverse 18-4) : `heatmapGroupe` surligne `temporal`+
 *    `groupe` ; `sunburst`/`treemap` exposent le drill `taxo` possédé (`S`) ; `waffleStatuts` re-dérive
 *    comme `listesRouges` (`F` partout) ; `sankey`/`bump` exposent le drill `listeRouge` possédé (`S`) ;
 *    `fiche.kpi` re-dérive sur TOUS les axes (`F`, mois INCLUS — 🔴 il affecte le comptage) ; `fiche.map`
 *    ne re-fetch que sur `temporal`/`annee`/`anneeSelect` (le LIEU est exclu de la carte, D-CARTE.1).
 *  - story 18-33 — `fiche.especes` REJOINT la table : la liste « Espèces de ce taxon » re-dérive via le
 *    MOTEUR (`especesFromRows` → `filterRows` COMPLET) ⇒ tous les axes la re-dérivent (`F`). En mode
 *    dégradé volume, le chip est GRISÉ (pilule « Filtres indisponibles »), jamais actif-mais-inerte.
 *  - story 18-54 — `funnelFraicheur` REJOINT la table : RE-TRAVAIL du stub 16-8 (observations statique)
 *    vers la parité espèces-distinctes re-dérivée du grain (`fraicheurFromRows` → `redriveSurface(
 *    excludeAxis:'annee')`). Désormais AFFECTÉ par les axes NON-année (lieu/mois/taxo/groupe/LR/réglo) ⇒
 *    `F`, sans aucun axe POSSÉDÉ (`S`) car display-only (jamais de drill). L'axe `annee` (BORNE + SET) est
 *    NEUTRALISÉ (`excludeAxis:'annee'` — les 4 fenêtres de fraîcheur SONT l'axe temporel propre) ⇒ absent.
 *  - story 18-59 — `calendarObs` REJOINT la table : ses DONNÉES deviennent réactives (temporel client
 *    pur + re-query/tout-ou-rien discriminant). Déclare `temporal`/`anneeSelect`/`groupe`/`listeRouge`/
 *    `statutReglementaire` en `F` (re-dérivation réelle ; PAS `geographic`/borne `annee`/`taxo`). Reste
 *    LECTURE SEULE au clic (drill 'na', AC7) — seul le chip apparaît.
 *  - RESTENT absents de la table ⇒ `[]` ⇒ pas de chip (`chip:'na'` au contrat) :
 *    `fiche.statutsDetail` (liste intrinsèque) et les blocs éditoriaux.
 *
 * Clé ABSENTE de la table ⇒ `[]` ⇒ pas de chip. Les surfaces rendues HORS `FichePromotedChartCard`
 * (`fiche.kpi`/`fiche.map`) consomment le MÊME cœur de chip via `<FicheChipBadge>` (story 18-15) : la
 * table reste la source UNIQUE des axes réactifs, quel que soit le rail de rendu.
 */
import { formatMonthLong } from '@/utils/formatters'
import { nomAffichableValeur } from '@/lib/nomsFr/nomAffichableTaxon'
import { libelleStatutFiltrable, REGL_TAG_LABEL, type RegionRef } from '@/lib/especeStatuts'
// Table de libellés UNIQUE des deux mondes (story backlog-popover-filtres…, D1). L'ex-`AXIS_LABEL`
// local vivait ici : c'était la 5ᵉ des cinq tables divergentes. Ne pas en ré-introduire une.
import { FILTER_LABELS } from '@/lib/filters/filterLabels'
import type { FicheFilterState } from './types'

/** Axe de filtre fiche pouvant figurer dans un chip (sous-ensemble des champs d'état).
 * `annee` = la BORNE de cadrage ; `anneeSelect` = le SET multi cliqué (prep-postepic16-10).
 * `taxo`/`listeRouge`/`statutReglementaire` = axes GRAIN-LIGNE (story 18-4) — exprimables dans
 * un chip depuis que les visus taxon se re-dérivent réellement sur eux (17-1/17-3/17-5). */
export type FicheChipAxis =
  | 'geographic'
  | 'temporal'
  | 'annee'
  | 'anneeSelect'
  | 'taxo'
  // story 18-15 — axe `groupe` (`group2_inpn`, posé 18-9, drillé par heatmapGroupe 18-10). Forward-
  // compat anticipé par l'en-tête du module : son ajout = +1 valeur d'union + 1 branche `axisDisplay`
  // + 1 libellé, sans verrou de liste d'axes en dur (mode `multi`, miroir `selectedGroup2`).
  // ⚠️ Le libellé ne se pose PLUS ici : `AXIS_LABEL` a été supprimé de ce module (story
  // `backlog-popover-filtres…`, D1). Un 9ᵉ axe s'ajoute dans `src/lib/filters/filterLabels.ts`
  // (`FILTER_LABELS`) ET dans `filterDisplayOrder.ts` — les deux sont typés sur cette union, donc
  // l'oubli casse le build. Suivre cette recette vers un symbole disparu ferait perdre le lecteur.
  | 'groupe'
  | 'listeRouge'
  | 'statutReglementaire'
  // Story `backlog-fiche-espece-perimetre-sous-especes` : périmètre de la fiche espèce. Libellé et
  // rangé comme les autres axes (popover, résumé de partage) ; ⚠️ ABSENT de `FICHE_STAT_AXIS_NATURE`
  // à dessein : il change la matière de TOUTE la fiche, un badge par carte ne dirait rien de plus.
  | 'perimetreEspece'

/**
 * Nature de la réaction d'une carte à un axe actif (story 18-8) :
 *  - `'filtre'`     : un changement de l'axe RE-DÉRIVE les chiffres rendus de la carte ;
 *  - `'surlignage'` : l'axe ne change PAS les chiffres mais MET EN ÉVIDENCE (anneau / ligne /
 *                     barre active). Toujours retirable sur place (parité territoire).
 */
export type ChipNature = 'filtre' | 'surlignage'

/** Détail d'un axe actif affiché dans le popover (cf. `FilterDetail` du cœur partagé).
 * ⚠️ `nature` est INTERNE au module fiche (+ tests) et n'est PLUS RENDUE depuis la story
 * `backlog-popover-filtres-ordre-libelles-tout-effacer` (D6) : le câblage la projetait en préfixe
 * verbe (« Filtré · » / « Mis en évidence · ») dans le `label`, ce que le popover territoire n'a
 * jamais fait. On la CALCULE toujours — un axe de surlignage marque le jeu de données au lieu de
 * le restreindre, et le modèle doit continuer de le savoir même si l'UI cesse de le dire. */
export interface FicheChipDetail {
  filterKey: FicheChipAxis
  label: string
  display: string
  nature: ChipNature
}

// Alias compacts pour la lisibilité de la table ci-dessous (1 caractère = 1 nature).
const F: ChipNature = 'filtre'
const S: ChipNature = 'surlignage'

/**
 * Table figée des axes RÉACTIFS par clé promue + leur NATURE (Étape 0 ; revisité story 18-8).
 * N'expose des axes QUE pour les cartes qui RÉAGISSENT à un changement de filtre (re-dérive
 * `F` OU surligne `S`). Toute autre clé (display-only, cube statique, section custom) ⇒ absente
 * ⇒ `[]` (voir en-tête du module). L'ORDRE D'INSERTION de chaque map = ordre canonique d'axe
 * (geographic → temporal → annee → anneeSelect → taxo → groupe → listeRouge → statutReglementaire) =
 * ordre de SORTIE de `ficheChipDetails` (déterministe, `Object.keys` préserve l'ordre des clés
 * non-numériques). ⚠️ Ce n'est PLUS l'ordre des lignes du POPOVER : celui-ci est
 * `FILTER_DISPLAY_ORDER`, appliqué en aval par le cœur partagé (story
 * `backlog-popover-filtres-ordre-libelles-tout-effacer`, D3) — le TEMPS y ferme la liste alors
 * qu'il ouvre celle-ci. Ne pas lire cet ordre d'insertion comme l'ordre affiché.
 */
export const FICHE_STAT_AXIS_NATURE: Record<string, Partial<Record<FicheChipAxis, ChipNature>>> = {
  // story 18-8 — `temporal: S` (mois = SURLIGNAGE : `filterRowsExcludingAxis(…,'mois')` le neutralise
  // du filtrage, `moisSelection` surligne la courbe) ; désormais EXPOSÉ et retirable (muet en 18-4).
  // Reste `F` : geographic + BORNE `annee` + SET `anneeSelect` (appliqués par `filterRows`) + axes
  // grain-ligne taxo/LR/réglo (`grainPheno`, 17-5). Invariant `annee` ⟺ `anneeSelect` (présence) tenu.
  // P-AXIS (correctif axe `groupe` 18-9) : la phéno re-dérive via `grainPheno`/`filterRows` qui APPLIQUE
  // `groupe` (group2_inpn) ⇒ `groupe: F` (inerte sur espèce, honnête sur taxon — un filtre groupe scope
  // bien la courbe). Manquait depuis 18-9 → la pastille sous-comptait.
  phenologie: { geographic: F, temporal: S, annee: F, anneeSelect: F, taxo: F, groupe: F, listeRouge: F, statutReglementaire: F },
  radialBarPheno: { geographic: F, temporal: S, annee: F, anneeSelect: F, taxo: F, groupe: F, listeRouge: F, statutReglementaire: F },
  // story 18-8 — l'annuel : BORNE `annee: F` (clippe l'axe X, `clipAnnuelByYear`) mais SET
  // `anneeSelect: S` (SURLIGNAGE : exclu par `filterRowsExcludingYearSelection`, `anneeHighlightValue`
  // surligne la barre). Le reste re-dérive ⇒ `F` (lieu/mois/borne + grain-ligne taxon 18-4 — inerte
  // sur espèce, ces axes n'y sont jamais posés).
  // story 18-67 — `groupe: F → S` : « Observations par année » est désormais VENTILÉE par groupe (barres
  //   empilées). L'axe `groupe` (abscisse-SÉRIES) est NEUTRALISÉ du redrive (`excludeAxis:'groupe'` au niveau
  //   group2) — le clic légende est un DRILL/surlignage de série, pas un re-scope chip → `S`, strict miroir
  //   d'`evolutionGroupes` (`groupe: S`). `annee` reste `F` (la borne clippe l'axe X), `anneeSelect` reste `S`
  //   (SET = surlignage). NB : au-delà de group2 (drill ordre/famille), c'est l'axe `taxo` qui porte la série
  //   (neutralisé par `excludeAxis:'taxo'`) — `taxo` reste `F` par parité avec `sunburst`/`treemap` qui
  //   exposent `taxo:S` UNIQUEMENT quand `taxo` EST leur abscisse possédée ; ici l'abscisse déclarée canonique
  //   est le groupe (vue group2 par défaut), donc on aligne sur `evolutionGroupes` (`groupe:S`, `taxo:F`).
  observationsAnnuelles: { geographic: F, temporal: F, annee: F, anneeSelect: S, taxo: F, groupe: S, listeRouge: F, statutReglementaire: F },
  // prep-postepic16-9/16-10 — accumulation (espèce) : STRICTE parité avec observationsAnnuelles.
  'fiche.accumulationObs': { geographic: F, temporal: F, annee: F, anneeSelect: S, taxo: F, groupe: F, listeRouge: F, statutReglementaire: F },
  // story 18-57 — effortRichesse (taxon) : 4ᵉ consommateur de `annuelFinal` → STRICTE parité avec
  // observationsAnnuelles/richesseAnnuelle (BORNE `annee: F` clippe l'axe X, SET `anneeSelect: S`
  // surligne ; le reste re-dérive ⇒ `F`). P14 deux étages.
  effortRichesse: { geographic: F, temporal: F, annee: F, anneeSelect: S, taxo: F, groupe: F, listeRouge: F, statutReglementaire: F },
  // story 18-58 — decouvertesAnnuelles (taxon) : axe ANNÉE → STRICTE parité avec observationsAnnuelles
  // (BORNE `annee: F` clippe l'axe X via decouvertesFinal, SET `anneeSelect: S` surligné/exclu via
  // excludeYearSelection ; le reste re-dérive ⇒ `F`). P14 deux étages, parité capture territoire.
  decouvertesAnnuelles: { geographic: F, temporal: F, annee: F, anneeSelect: S, taxo: F, groupe: F, listeRouge: F, statutReglementaire: F },
  // story 18-59 — calendarObs REJOINT la table : ses DONNÉES deviennent réactives aux filtres (la
  // justification 18-12 « l'axe ne re-dérive rien » est VOIDÉE). Le TEMPOREL filtre RÉELLEMENT les jours
  // via `filterJournalierTemporal` (pure fn client) : mois `temporal`, SET `anneeSelect` ET BORNE `annee`
  // (le calendrier respecte la même fenêtre « Depuis N » que les autres charts — verrou « année atomique »)
  // ⇒ `F` (jamais `S` : les jours non retenus DISPARAISSENT, pas un surlignage cosmétique). Les
  // DISCRIMINANTS (`groupe`/`listeRouge`/`statutReglementaire`) re-scopent les données : re-query serveur
  // par set de cd_ref (supra, décision C) OU tout-ou-rien (espèce, décision D) ⇒ `F`. PAS `geographic`
  // (le journalier est cd_ref/rang-scopé, jamais zone-filtré) ; PAS `taxo` (drill non re-queryé, hors
  // trigger AC5). La carte reste LECTURE SEULE au clic (drill 'na', AC7) — seul le chip apparaît.
  calendarObs: { temporal: F, annee: F, anneeSelect: F, groupe: F, listeRouge: F, statutReglementaire: F },
  // story 18-4 (TR4/D3) — richesse annuelle TAXON re-dérivée (`richesseFromRows`, même base que l'annuel)
  //   ⇒ SET `anneeSelect: S`, invariant année atomique préservé.
  // story 18-68 — `groupe: F → S` (STRICTE parité avec sa JUMELLE `observationsAnnuelles`/18-67) : « Richesse
  //   par année » est désormais VENTILÉE par groupe (barres empilées, COUNT DISTINCT). L'axe `groupe`
  //   (abscisse-SÉRIES) est NEUTRALISÉ du redrive (`excludeAxis:'groupe'` au niveau group2) — le clic légende
  //   est un DRILL/surlignage de série, pas un re-scope chip → `S`, miroir d'`evolutionGroupes`/`observations
  //   Annuelles`. `annee` reste `F` (la borne clippe l'axe X), `anneeSelect` reste `S`. Au-delà de group2
  //   (drill ordre/famille), c'est l'axe `taxo` qui porte la série (neutralisé par `excludeAxis:'taxo'`) —
  //   `taxo` reste `F` (alignement `evolutionGroupes` : `taxo:S` réservé aux cartes dont `taxo` EST l'abscisse
  //   possédée). NB : `effortRichesse` (mono-série, NON ventilé) garde `groupe: F`.
  richesseAnnuelle: { geographic: F, temporal: F, annee: F, anneeSelect: S, taxo: F, groupe: S, listeRouge: F, statutReglementaire: F },
  // story 18-4/18-8 — listesRouges / statutsReglementaires RE-DÉRIVÉES ENSEMBLE (`statutsDerive` →
  // `statutsFromRows` → `filterRows` SANS exclusion d'axe). TOUS les axes les re-dérivent (y compris
  // le SET `anneeSelect` ET `groupe`, appliqués par `filterRows`) ⇒ `F` partout, AUCUN surlignage. +`groupe: F` (P-AXIS).
  listesRouges: { geographic: F, temporal: F, annee: F, anneeSelect: F, taxo: F, groupe: F, listeRouge: F, statutReglementaire: F },
  statutsReglementaires: { geographic: F, temporal: F, annee: F, anneeSelect: F, taxo: F, groupe: F, listeRouge: F, statutReglementaire: F },
  // story `backlog-statuts-s4` — `fiche.repartitionLr` : le bloc chiffré POSSÈDE l'axe `listeRouge`
  // (`S`) et SUBIT tous les autres (`F`). C'est le seul point de la table où cette clé diffère de
  // `listesRouges`, sa voisine de donnée — et c'est tout le sujet de la story.
  //
  // ⚠️ **Une stat qui possède un axe ne se le réapplique JAMAIS à elle-même** (AC7). Sans ce `S`,
  // le visiteur clique « NT · 12 espèces », le bloc se recalcule sur son propre filtre et n'affiche
  // plus que « NT · 100 % » : le tableau qu'il consultait s'effondre sous son doigt, et il ne peut
  // plus passer de NT à EN sans d'abord annuler. Le dénominateur ment dans la foulée — « 12 espèces
  // évaluées sur 12 présentes », soit 100 % d'évaluation sur un taxon qui en évalue 37 % (AC8).
  //
  // ⚠️ **L'échec est VERT en CI** : le bloc s'affiche, les chiffres sont cohérents entre eux, ils
  // sont simplement inutiles. D'où un test dédié (AC7) et non « l'évidence de couloir ». Même
  // motif que les DEUX `S` de `chordStatuts`/`sankeyGroupesStatuts` — la neutralisation réelle vit
  // dans le memo du binding, cette table ne fait que la DÉCLARER.
  'fiche.repartitionLr': { geographic: F, temporal: F, annee: F, anneeSelect: F, taxo: F, groupe: F, listeRouge: S, statutReglementaire: F },

  // ───────────────────────── story 18-15 — extension chip aux 6 cubes + non-cartes ─────────────────────────

  // KPI (espèce + taxon) — RE-DÉRIVE sur TOUS les axes (`deriveKpiFromRows` espèce / `deriveTaxonKpiFromRows`
  // taxon : `filterRows` COMPLET, AUCUNE exclusion ⇒ même le SET `anneeSelect` re-dérive ⇒ `F`). 🔴 le MOIS
  // (`temporal`) AFFECTE le comptage (preuve `deriveKpiFromRows` selectors.ts) ⇒ `F` (jamais masqué). Les axes
  // grain-ligne (taxo/groupe/LR/réglo) ne sont JAMAIS posés sur fiche espèce ⇒ inertes (`axisDisplay`→null,
  // non affichés) ; sur taxon ils re-dérivent réellement ⇒ `F` honnête. Une seule map sert les deux contextes.
  'fiche.kpi': { geographic: F, temporal: F, annee: F, anneeSelect: F, taxo: F, groupe: F, listeRouge: F, statutReglementaire: F },
  // story 18-51 — radarComparaison (profil biodiversité, séries = familles) : DISPLAY-ONLY re-dérivant
  // (modèle EXACT de `fiche.kpi`). Re-dérive via `redriveSurface` SANS exclusion d'axe ⇒ TOUS les axes
  // recomposent les polygones ⇒ `F` partout, AUCUN `S` (le radar ne possède aucun axe de drill : pas de
  // surlignage). 🔴 le MOIS (`temporal`) AFFECTE le comptage (axe « saisonnalité ») ⇒ `F`. Copie tel quel.
  radarComparaison: { geographic: F, temporal: F, annee: F, anneeSelect: F, taxo: F, groupe: F, listeRouge: F, statutReglementaire: F },
  // story 18-54 — funnelFraicheur (fraîcheur des connaissances, 4 cohortes d'espèces distinctes) :
  // DISPLAY-ONLY re-dérivant (modèle de `radarComparaison`/`fiche.kpi`) MAIS l'axe `annee` est l'ABSCISSE
  // PROPRE de la carte (les 4 fenêtres de fraîcheur) → NEUTRALISÉ via `redriveSurface(excludeAxis:'annee')`
  // (BORNE `annee` ET SET `anneeSelect`) ⇒ NI `annee` NI `anneeSelect` dans la table. Les axes NON-année
  // (lieu/mois/taxo/groupe/LR/réglo) RE-SCOPENT les cohortes ⇒ `F`. AUCUN `S` : la carte ne possède aucun
  // axe de drill (jamais d'`onSelect`, ∈ OPTIN_VERBATIM_READONLY_KEYS) → carte affectée-SANS-source.
  funnelFraicheur: { geographic: F, temporal: F, taxo: F, groupe: F, listeRouge: F, statutReglementaire: F },
  // CARTE (espèce + taxon) — re-fetch serveur via `useFicheMaillesData` → `serializeGeoFilters`, qui ne
  // sérialise QUE `mois`/`annee_min/max`/`annees`. Le LIEU (`geographic`) est DÉLIBÉRÉMENT EXCLU de la carte
  // (D-CARTE.1, 17-6 : mismatch partition mailles) et les axes grain-ligne ne franchissent jamais la carte
  // ⇒ ne déclarer QUE les axes qui la concernent réellement (honnêteté, user-story : « sans qu'une carte
  // m'affiche un filtre qui ne la concerne pas »). DIVERGE volontairement du §B (imprécis) — la vérité-terrain
  // est le sérialiseur. Invariant année atomique tenu (`annee` ⟺ `anneeSelect`).
  // Story 18-37 — LR/statut désormais transmis via intersection cd_ref (option B). LIEU toujours exclu (D-CARTE.1).
  'fiche.map': { temporal: F, annee: F, anneeSelect: F, listeRouge: F, statutReglementaire: F },

  // heatmapGroupe — story 18-69 : sa matrice RE-DÉRIVE désormais sur le grain-ligne (double-chemin
  // `heatmapPointsFromRows` ↔ cube verbatim), à parité avec le territoire (`HeatmapMoisGroupe` applique
  // l'année) et avec ses cartes-sœurs `groupes`/`pieGroupes`. Les axes qui re-scopent réellement la
  // matrice ⇒ `F` : BORNE `annee` (le fix — l'ancien « n'affecte ni annee ni lieu » est VOIDÉ), SET
  // `anneeSelect`, `geographic`, `taxo`, `listeRouge`, `statutReglementaire`. `temporal` (mois) et `groupe`
  // restent `S` : ils SURLIGNENT (colonne mois / ligne groupe) et sont NEUTRALISÉS du redrive (sinon ils
  // retireraient des mois/groupes de la matrice). En dégradé tooLarge, repli cube verbatim (lecture seule).
  heatmapGroupe: { geographic: F, temporal: S, annee: F, anneeSelect: F, taxo: F, groupe: S, listeRouge: F, statutReglementaire: F },
  // sunburstTaxo / treemapTaxo — story 18-36 : la composition RE-DÉRIVE désormais son arbre via le MOTEUR
  // (`compositionTaxoFromRows` → `redriveSurface(excludeAxis:'taxo')`) ⇒ tous les axes NON-abscisse
  // (lieu/mois/borne+set année/groupe/LR/réglo) recomposent l'arbre des observations filtrées ⇒ `F`.
  // SEUL le drill `taxo` reste POSSÉDÉ (l'abscisse de la carte EST la hiérarchie taxo, neutralisée de la
  // re-composition par `excludeAxis:'taxo'` — sinon l'arbre s'auto-collapserait au sous-arbre cliqué) ⇒
  // `S` (surligne/zoome la PAGE sans re-dériver LES CHIFFRES de la carte). Miroir de `listesRouges`/
  // `waffleStatuts` (set complet `F`) SAUF l'axe d'abscisse possédé. Invariant année atomique tenu.
  sunburstTaxo: { geographic: F, temporal: F, annee: F, anneeSelect: F, taxo: S, groupe: F, listeRouge: F, statutReglementaire: F },
  treemapTaxo: { geographic: F, temporal: F, annee: F, anneeSelect: F, taxo: S, groupe: F, listeRouge: F, statutReglementaire: F },
  // waffleStatuts — RE-DÉRIVE sur `statutsFinal.especes` (`statutsFromRows`, miroir EXACT de `listesRouges`)
  // ⇒ set complet `F` (tous les axes re-dérivent la distribution LR, `groupe` inclus — P-AXIS), AUCUN surlignage.
  waffleStatuts: { geographic: F, temporal: F, annee: F, anneeSelect: F, taxo: F, groupe: F, listeRouge: F, statutReglementaire: F },
  // sankeyGroupesStatuts — story S7 (ADR-18Cx-01 D2) : MIS À PARITÉ du chord son JUMEAU. N'est PLUS une
  //   source statique : RE-DÉRIVE du grain-ligne (memo `sankeyData` clone de `chordMatrix`) ⇒ nature-set
  //   IDENTIQUE à `chordStatuts` — DEUX axes POSSÉDÉS auto-exclus (Décision F) : `groupe` (nœuds groupe grisés)
  //   ET `listeRouge` (nœuds LR grisés) ⇒ `S` ; tous les AUTRES (lieu/mois/borne+set année/taxo/réglo) RE-SCOPENT
  //   le flux ⇒ `F`. `anneeSelect` DEVIENT `F` (le SET `selectedAnnees` filtre désormais l'univers — invariant
  //   année atomique `annee` ⟺ `anneeSelect` RÉTABLI, l'exception 18-61 Décision D est VOIDÉE par la re-dérive).
  sankeyGroupesStatuts: { geographic: F, temporal: F, annee: F, anneeSelect: F, taxo: F, groupe: S, listeRouge: S, statutReglementaire: F },
  // bumpStatutsLR — SOURCE STATIQUE (verbatim `statutsEspeces`, `unfilteredHint` codé en dur) qui DRILLE
  //   `listeRouge` ⇒ `S` (axe de drill possédé). story 18-61 (Décision A) — la BORNE `annee` est un chip RETIRABLE
  //   (`F`) : le bump APPLIQUE la borne (`clipBumpByYear`). story 18-61 (Décision D — exception à l'invariant année
  //   atomique) — `anneeSelect` NON exposé : le bump applique la borne mais PAS le SET `selectedAnnees` (cube statique
  //   non re-grainé) ⇒ le déclarer afficherait un chip mensonger. (Le sankey son ex-jumeau a quitté ce régime en S7.)
  bumpStatutsLR: { annee: F, listeRouge: S },
  // story 18-45 — bumpFamilles (classement des familles par année) : RE-DÉRIVE sur tous les axes
  // NON-abscisse (lieu/mois/borne+set année/groupe/LR/réglo) via `redriveSurface(excludeAxis:'taxo')`
  // ⇒ `F` (le SET `anneeSelect` FILTRE aussi — Décision C/Option A, ≠ surlignage des annuels). SEUL
  // l'axe `taxo` est POSSÉDÉ (abscisse-famille neutralisée du redrive ; clic famille → grisage + clip
  // de la PAGE sans collapser le bump) ⇒ `S`. Nature-set IDENTIQUE à sunburst/treemap. Invariant
  // année atomique tenu (annee ⟺ anneeSelect présents).
  bumpFamilles: { geographic: F, temporal: F, annee: F, anneeSelect: F, taxo: S, groupe: F, listeRouge: F, statutReglementaire: F },
  // story 18-46 — areaBumpFamilles (jumeau VOLUME) : nature-set IDENTIQUE à bumpFamilles (re-dérive
  // sur tous les axes non-abscisse via `redriveSurface(excludeAxis:'taxo')` ⇒ `F` ; seul `taxo` POSSÉDÉ ⇒ `S`).
  areaBumpFamilles: { geographic: F, temporal: F, annee: F, anneeSelect: F, taxo: S, groupe: F, listeRouge: F, statutReglementaire: F },
  // story 18-49 — scatterRichesse (richesse vs abondance, 1 famille = 1 point) : nature-set IDENTIQUE
  // à bumpFamilles (RE-DÉRIVE sur tous les axes non-abscisse via `redriveSurface(excludeAxis:'taxo')`
  // ⇒ `F` — y compris les axes année, qui FILTRENT la richesse/abondance sans être l'abscisse ; X =
  // richesse, donc PAS de fourche double-axe, Décision B). SEUL `taxo` POSSÉDÉ (abscisse-famille
  // neutralisée du redrive ; clic point → grisage + clip de la PAGE sans collapser le nuage) ⇒ `S`.
  scatterRichesse: { geographic: F, temporal: F, annee: F, anneeSelect: F, taxo: S, groupe: F, listeRouge: F, statutReglementaire: F },
  // story 18-56 — topEspeces (top 15 espèces en barres) : RE-DÉRIVE sur TOUS les axes via
  // `redriveSurface` SANS `excludeAxis` (`filterRows` COMPLET — la barre n'a pas d'abscisse-axe à
  // neutraliser, comme `especesFromRows`/`fiche.especes`) ⇒ tous `F`. AUCUN axe `S` : le clic
  // NAVIGUE vers `/espece/[cd_ref]` (drilldown `na`, Décision B) — il ne pose/surligne aucun filtre
  // (il n'existe AUCUN axe `espece` filtrable dans le store fiche). Modèle = `fiche.especes` (tous F).
  topEspeces: { geographic: F, temporal: F, annee: F, anneeSelect: F, taxo: F, groupe: F, listeRouge: F, statutReglementaire: F },
  // story 18-47 — groupes (circle-packing par group2_inpn) : RE-DÉRIVE sur tous les axes NON-abscisse
  // (lieu/mois/borne+set année/taxo/LR/réglo) via `redriveSurface(excludeAxis:'groupe')` ⇒ `F`. SEUL
  // l'axe `groupe` est POSSÉDÉ (abscisse-group2 neutralisée du redrive ; clic groupe → grisage + clip
  // de la PAGE sans collapser la bulle) ⇒ `S` (Décision H). Invariant année atomique tenu (annee ⟺ anneeSelect).
  groupes: { geographic: F, temporal: F, annee: F, anneeSelect: F, taxo: F, groupe: S, listeRouge: F, statutReglementaire: F },
  // story 18-55 — pieGroupes (camembert par group2_inpn) : nature-set IDENTIQUE à `groupes` (jumeau).
  // RE-DÉRIVE sur tous les axes NON-abscisse (lieu/mois/borne+set année/taxo/LR/réglo) via
  // `redriveSurface(excludeAxis:'groupe')` ⇒ `F` ; SEUL l'axe `groupe` POSSÉDÉ (abscisse-group2
  // neutralisée du redrive ; clic secteur → grisage + clip page sans collapser le camembert) ⇒ `S`
  // (Décision H). Invariant année atomique tenu (annee ⟺ anneeSelect).
  pieGroupes: { geographic: F, temporal: F, annee: F, anneeSelect: F, taxo: F, groupe: S, listeRouge: F, statutReglementaire: F },
  // story 18-50 — swarmplotEspeces (swarm des espèces par group2_inpn) : nature-set IDENTIQUE à `groupes`
  // (RE-DÉRIVE sur tous les axes NON-abscisse via `redriveSurface(excludeAxis:'groupe')` ⇒ `F` ; SEUL
  // l'axe `groupe` POSSÉDÉ — abscisse-group2 neutralisée, clic groupe → grisage + clip page sans
  // collapser le swarm ⇒ `S`, Décision J). Invariant année atomique tenu (annee ⟺ anneeSelect).
  swarmplotEspeces: { geographic: F, temporal: F, annee: F, anneeSelect: F, taxo: F, groupe: S, listeRouge: F, statutReglementaire: F },
  // story 18-53 — evolutionGroupes (stream X = année, séries = group2_inpn) : DEUX axes POSSÉDÉS (P-AXIS).
  // `groupe` (séries auto-exclues du redrive via `excludeAxis:'groupe'` ; clic légende → grisage + clip
  // de la PAGE sans collapser le stream) ⇒ `S` ; `anneeSelect` (SET d'années STRIPÉ du redrive — Décision C ;
  // clic graphique → SURLIGNAGE `YearHighlightLayer`, parité STRICTE du STREAM territoire qui highlight,
  // ≠ bumpFamilles qui FILTRE le set) ⇒ `S`. Tous les AUTRES axes (lieu/mois/BORNE `annee`/taxo/LR/réglo)
  // RE-SCOPENT le stream ⇒ `F`. Invariant année atomique : la BORNE `annee` reste `F` (clippe l'axe X),
  // SEUL le SET `anneeSelect` est `S`.
  evolutionGroupes: { geographic: F, temporal: F, annee: F, anneeSelect: S, taxo: F, groupe: S, listeRouge: F, statutReglementaire: F },

  // story 18-52 — chordStatuts (Groupes × Statuts LR) : PREMIER nature-set à DEUX `S` (P-AXIS). DEUX axes
  // POSSÉDÉS auto-exclus de la re-dérive (Décision F/I) — `groupe` (arcs/rubans de groupe grisés) ET
  // `listeRouge` (arcs/rubans de statut grisés) ⇒ `S` ; tous les AUTRES axes (lieu/mois/borne+set année/
  // taxo/réglo) RE-SCOPENT la matrice via la composition manuelle façon 18-35 ⇒ `F`.
  chordStatuts: { geographic: F, temporal: F, annee: F, anneeSelect: F, taxo: F, groupe: S, listeRouge: S, statutReglementaire: F },

  // ───────────────────────── story 18-33 — fiche.especes re-dérivée (bug P0) ─────────────────────────
  // La table « Espèces de ce taxon » re-dérive sa liste via le MOTEUR (`especesFromRows` →
  // `filterRows` COMPLET, AUCUNE exclusion d'axe : la table n'a pas d'abscisse-axe à neutraliser)
  // ⇒ TOUS les axes appliqués la RE-DÉRIVENT (`F`), AUCUN surlignage. Miroir de `listesRouges`/
  // `waffleStatuts` (même contrat de re-dérivation complète). En mode dégradé volume, le chip est
  // GRISÉ par l'explorable (pilule « Filtres indisponibles »), pas exposé actif-mais-inerte (AC5/AC6).
  'fiche.especes': { geographic: F, temporal: F, annee: F, anneeSelect: F, taxo: F, groupe: F, listeRouge: F, statutReglementaire: F },
}

/** Normalise une valeur d'axe discret (scalaire | tableau | null) en tableau. */
function toArray<T>(val: T | T[] | null | undefined): T[] {
  if (val === null || val === undefined) return []
  return Array.isArray(val) ? val : [val]
}

/**
 * Libellé d'affichage d'un axe ACTIF, ou `null` si l'axe n'est pas contraint.
 * `resolveZoneName` projette un `code_zone` vers son nom lisible (fallback = le code).
 */
function axisDisplay(
  axis: FicheChipAxis,
  filters: FicheFilterState,
  resolveZoneName: (code: string) => string,
  regionRef: RegionRef = [],
): string | null {
  if (axis === 'geographic') {
    const codes = toArray(filters.geographic)
    if (codes.length === 0) return null
    return codes.map(resolveZoneName).join(', ')
  }
  if (axis === 'temporal') {
    const mois = toArray(filters.temporal)
    if (mois.length === 0) return null
    return mois.map((m) => formatMonthLong(m)).join(', ')
  }
  if (axis === 'anneeSelect') {
    // SET multi cliqué (prep-postepic16-10) — « a, b » (années dans l'ordre du clic).
    const set = filters.selectedAnnees
    if (set == null || set.length === 0) return null
    return set.join(', ')
  }
  // — Axes GRAIN-LIGNE (story 18-4) — normalisés via `toArray` ; vide ⇒ `null` (pas de chip).
  if (axis === 'taxo') {
    // Sous-groupe(s) « Affiner sous… » : `string[]` (1 élément, axe single), valeur LATINE
    // (famille, ordre… ou binôme d'espèce sous une famille). Série `backlog-noms-fr` (D-N1) : le
    // chip affiche le nom français (« Accipitridés »), le latin seul sans nom ; la valeur ne change pas.
    const sub = toArray(filters.taxo)
    if (sub.length === 0) return null
    return sub.map((v) => nomAffichableValeur(v).principal).join(', ')
  }
  if (axis === 'groupe') {
    // story 18-15 — axe `groupe` (`group2_inpn`, mode multi). Valeur(s) déjà lisible(s) (nom du
    // groupe INPN, ex. « Oiseaux ») — jointe(s) telle(s) quelle(s) ; vide ⇒ `null` (pas de chip).
    const groupes = toArray(filters.groupe)
    if (groupes.length === 0) return null
    return groupes.join(', ')
  }
  if (axis === 'listeRouge') {
    // Clés d'identité de statut → libellé qui DIT SA PORTÉE (story `backlog-statuts-s2`, AC5) :
    // « Vulnérable · Nationale », « Vulnérable · toutes portées ». Source UNIQUE
    // (`libelleStatutFiltrable`), partagée avec la pastille de `FicheFiltres` — deux formulations
    // du même filtre sur deux surfaces seraient exactement la divergence que C2 a mesurée.
    //
    // ⚠️ « Vulnérable » tout court est un chip qui MENT dès qu'il y a quatre portées : il laisse
    // croire que le filtre porte sur la Liste Rouge affichée, alors qu'il en a choisi une autre.
    const cles = toArray(filters.listeRouge)
    if (cles.length === 0) return null
    return cles.map((c) => libelleStatutFiltrable(c, regionRef)).join(', ')
  }
  if (axis === 'statutReglementaire') {
    // Tags réglementaires (`'protege'`/`'znieff'`) → libellé via `REGL_TAG_LABEL` (source unique
    // partagée avec `FicheFiltres`, story 18-4). Tag inconnu relayé tel quel.
    const tags = toArray(filters.statutReglementaire)
    if (tags.length === 0) return null
    return tags.map((t) => REGL_TAG_LABEL[t] ?? t).join(', ')
  }
  if (axis === 'perimetreEspece') {
    return filters.perimetreEspece === 'avec_sous_especes' ? 'Avec ses sous-espèces' : null
  }
  // annee — BORNE / plage continue (bornes ouvertes par null).
  const annee = filters.annee
  if (annee == null || (annee.min === null && annee.max === null)) return null
  if (annee.min !== null && annee.max !== null) return `${annee.min}–${annee.max}`
  if (annee.min !== null) return `Depuis ${annee.min}`
  return `Jusqu'à ${annee.max}`
}

/**
 * Détails du chip d'une carte promue : pour chaque axe RÉACTIF (table `FICHE_STAT_AXIS_NATURE`)
 * qui est ACTIF dans `filters`, une ligne `{ filterKey, label, display, nature }` — qu'il
 * RE-DÉRIVE (`'filtre'`) OU SURLIGNE (`'surlignage'`). Le cœur partagé compte `details.length`
 * (SOMME des deux natures, AC4). Vide ⇒ le cœur rend `null` (parité display-only, AC6). Pur (le
 * câblage gère le retrait).
 *
 * ⚠️ L'ordre d'insertion de la map n'est PLUS l'ordre des lignes du popover : depuis la story
 * `backlog-popover-filtres-ordre-libelles-tout-effacer` (D3), le cœur partagé
 * `FilterCountBadgeView` re-trie sur `FILTER_DISPLAY_ORDER` — UN SEUL point d'application, commun
 * aux deux mondes. Ne pas re-trier ici : ce module ne fait que décrire les axes réactifs.
 */
export function ficheChipDetails(
  statKey: string,
  filters: FicheFilterState,
  resolveZoneName: (code: string) => string,
  /**
   * Région de référence du tenant (`admin_config['region_ref']`) — sert au SEUL axe
   * `listeRouge`, pour distinguer « Régionale » de « Régionale (autre région) » (AC5).
   *
   * ⚠️ **Absente ⇒ le libellé reste NEUTRE, jamais faux** : `libelleStatutFiltrable` rend
   * « Régionale » plutôt que d'affirmer « autre région » sur la foi d'une information qu'il n'a
   * pas. C'est ce qui rend ce paramètre optionnel sans danger — aucun émetteur ne produit
   * aujourd'hui de clé portant une portée (les cubes n'en connaissent pas), et le jour où S3/S4
   * en produiront, cet argument devra être câblé pour gagner en précision, pas en justesse.
   */
  regionRef: RegionRef = [],
): FicheChipDetail[] {
  const natureByAxis = FICHE_STAT_AXIS_NATURE[statKey]
  if (!natureByAxis) return []
  const details: FicheChipDetail[] = []
  for (const axis of Object.keys(natureByAxis) as FicheChipAxis[]) {
    const nature = natureByAxis[axis]
    if (nature === undefined) continue
    const display = axisDisplay(axis, filters, resolveZoneName, regionRef)
    if (display === null) continue
    details.push({ filterKey: axis, label: FILTER_LABELS[axis], display, nature })
  }
  return details
}
