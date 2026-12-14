// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Contrat de parité fiche ↔ territoire EXÉCUTABLE (story 18-12, D-garde-fou) — SOURCE DE VÉRITÉ
 * reviewée en diff qui rend `docs/parite-fiche-territoire.md` exécutable. Une ligne OBLIGATOIRE
 * par représentation rendue sur la fiche (union des contextes espèce ∪ taxon + éditoriaux + table
 * `fiche.especes`). La soustraction de la mention synthétique statuts a disparu avec la mention
 * elle-même (story `backlog-statuts-c3`).
 *
 * ⚠️ Ce module N'IMPLÉMENTE rien — c'est un INSTRUMENT DE MESURE. Il PHOTOGRAPHIE l'état courant
 * de la parité (au HEAD : `2e682cd` / story 18-11) et le VERROUILLE via le test 3-gardes
 * (`__tests__/ficheParityContract.test.ts`). À chaque story de parité suivante, le dev met à jour
 * la ligne concernée (un `{deferred}` → `'parity'`) ⇒ la garde G2 force la PREUVE du câblage avant
 * de pouvoir déclarer la parité. « Différer en silence devient impossible. »
 *
 * Sémantique des 4 champs (= les colonnes du contrat de portage P1/P3/P7 + le menu d'options Epic 19) :
 *  - `drilldown`   : la représentation est-elle cliquable → pose un filtre / drill-down (cross-filter) ?
 *  - `chip`        : a-t-elle un chip « filtré / mis en évidence » propre, retirable sur place ?
 *  - `adminExpose` : est-elle pilotable en visibilité + ordre par l'admin ET dans le chipset visiteur ?
 *  - `chartMenu`   : le menu d'options du graphique (info / plein écran / vue tableau / PNG / embed)
 *                    est-il porté à parité (story 19-6, Epic 19) ? Atteste la PROJECTION neutre
 *                    `ficheChartTarget(key) → ChartActionTarget → capabilities ∩ DEFAULT_FICHE`
 *                    (calculée DANS le test — AC6, ce module reste pur), pas le rendu. `'na'` pour
 *                    les représentations structurellement SANS menu (éditoriaux montés hors
 *                    `FichePromotedChartCard` + table descendante `fiche.especes`).
 *
 * Valeurs `ParityCell` :
 *  - `'parity'`        : à parité territoire (pour `drilldown`, PROUVÉ par G2 — pas seulement déclaré) ;
 *  - `'na'`            : capacité structurellement INAPPLICABLE (un KPI/éditorial/carte n'a pas de
 *                        drill-down ; un chip n'a pas de sens hors carte promue). Inerte pour G2/G3,
 *                        compté à part — JAMAIS pour masquer un différé (ça, c'est `{deferred}`) ;
 *  - `{ deferred }`    : capacité présente sur le territoire, encore absente/incomplète sur la fiche.
 *                        La raison DOIT être non vide ET citer un n° de story (G3, regex `/\b\d+-\d+\b/`).
 *
 * Module PUR : ZÉRO import `db`/`vm`/React (préserve l'invariant client-safe de `fiches/*`). C'est
 * une FEUILLE — consommée par le test de parité, jamais par le rendu (pas de cycle, pas de surcoût runtime).
 */

/** Une cellule du contrat : à parité, non applicable, ou différée (raison + n° de story). */
export type ParityCell = 'parity' | 'na' | { deferred: string }

/** Une ligne du contrat = la parité des 4 capacités d'une représentation. */
export interface ParityRow {
  drilldown: ParityCell
  chip: ParityCell
  adminExpose: ParityCell
  /** Menu d'options du graphique (Epic 19, story 19-6). `'na'` = représentation sans menu. */
  chartMenu: ParityCell
}

/**
 * Le contrat. Une ligne par représentation rendue (22 au HEAD 18-11). Valeurs transcrites de la
 * matrice `docs/parite-fiche-territoire.md` (§« Matrice de parité — fiche TAXON » ; la référence
 * était un n° de ligne, déjà périmé et re-décalé par toute insertion en amont — ancrer sur le
 * TITRE, jamais sur une ligne), RÉCONCILIÉES avec le câblage observé : la
 * matrice tranche l'**applicabilité** (`'na'`), le câblage tranche la **réalité** (`'parity'` vs
 * `{deferred}`). Divergences documentées dans le journal de la story 18-12.
 */
export const FICHE_PARITY_CONTRACT: Record<string, ParityRow> = {
  // ── Famille analytique NATIVE (`fiche.*`) ────────────────────────────────────
  // KPI : axe `none` → pas de drill. story 18-15 — chip DÉSORMAIS à parité : re-dérive sur tous les
  // axes (mois inclus) via le cœur partagé `<FicheChipBadge>` (entrée `fiche.kpi` dans FICHE_STAT_AXIS_NATURE).
  'fiche.kpi': { drilldown: 'na', chip: 'parity', adminExpose: 'parity', chartMenu: 'parity' },
  // Carte : re-fetch serveur par filtre (pas un clic-filtre) ⇒ drill 'na'. story 18-15 — chip à parité :
  // expose mois/année (LIEU exclu du re-fetch carte, D-CARTE.1) via `<FicheChipBadge>` (entrée `fiche.map`).
  'fiche.map': { drilldown: 'na', chip: 'parity', adminExpose: 'parity', chartMenu: 'parity' },
  // ⛔ La ligne `fiche.statutLr` (badge consolidé espèce, axe `none`) a été RETIRÉE le
  // 2026-08-06 avec sa surface. Une ligne de contrat sans surface rendue est signalée « dead »
  // par `ficheParityContract.test.ts` : ce fichier ne survit pas à un retrait à moitié fait.
  // Détail des statuts (espèce-only, story `backlog-statuts-s3`) : liste intrinsèque, axe
  // `none`. Pas d'accordéon ni de seconde liste filtrable — décision de produit : le
  // cross-filter, jamais une seconde liste. D'où `drilldown` et `chip` en 'na'.
  'fiche.statutsDetail': { drilldown: 'na', chip: 'na', adminExpose: 'parity', chartMenu: 'parity' },
  // Répartition Liste rouge (taxon-only, story `backlog-statuts-s4`) : à parité STRICTE des
  // cartes statuts promues. Drill câblé (clic ligne → `promotedSelect('fiche.repartitionLr')` →
  // `chartSelectionToFicheFilterEvent` `redListCategory`→`listeRouge`, prouvé G2) ; chip à parité
  // (entrée dans `FICHE_STAT_AXIS_NATURE`, avec `listeRouge` en `S` — l'axe POSSÉDÉ) ; pilotable
  // admin + chipset. C'est la PREMIÈRE visu `fiche.*` native à porter un drill : les quatre
  // précédentes sont soit des badges, soit des surfaces sans axe.
  'fiche.repartitionLr': { drilldown: 'parity', chip: 'parity', adminExpose: 'parity', chartMenu: 'parity' },
  // Accumulation : matrice Cross-filter `—` (applicabilité) malgré le promotedSelect câblé ⇒ drill 'na' ;
  // chip à parité (présente dans FICHE_STAT_AXIS_NATURE, story 18-8).
  'fiche.accumulationObs': { drilldown: 'na', chip: 'parity', adminExpose: 'parity', chartMenu: 'parity' },

  // ── Promues : temporel / phénologie ──────────────────────────────────────────
  phenologie: { drilldown: 'parity', chip: 'parity', adminExpose: 'parity', chartMenu: 'parity' },
  radialBarPheno: { drilldown: 'parity', chip: 'parity', adminExpose: 'parity', chartMenu: 'parity' },
  observationsAnnuelles: { drilldown: 'parity', chip: 'parity', adminExpose: 'parity', chartMenu: 'parity' },
  richesseAnnuelle: { drilldown: 'parity', chip: 'parity', adminExpose: 'parity', chartMenu: 'parity' },
  // story 18-57 — effort vs richesse (ligne 2 séries, taxon-only) portée à PARITÉ STRICTE comme les
  // annuels : drill `anneeSelect` câblé (clic point → `promotedSelect('effortRichesse')` →
  // `chartSelectionToFicheFilterEvent` `{dim:'annee'}` → axe `anneeSelect`, prouvé G2) ; chip à parité
  // (entrée `effortRichesse` dans FICHE_STAT_AXIS_NATURE) ; pilotable admin + chipset (sans `minRang`,
  // `defaultVisible:false`). 4ᵉ consommateur de `annuelFinal` (aucun sélecteur neuf).
  effortRichesse: { drilldown: 'parity', chip: 'parity', adminExpose: 'parity', chartMenu: 'parity' },
  // story 18-58 — rythme de découverte (histogramme à axe année, taxon-only) à PARITÉ STRICTE comme
  // les annuels : drill `anneeSelect` câblé (clic barre → `promotedSelect('decouvertesAnnuelles')` →
  // `{dim:'annee'}` → axe `anneeSelect`) ; chip à parité (entrée dans FICHE_STAT_AXIS_NATURE) ;
  // pilotable admin + chipset (sans `minRang`, `defaultVisible:false`). Série `decouvertes` dédiée.
  decouvertesAnnuelles: { drilldown: 'parity', chip: 'parity', adminExpose: 'parity', chartMenu: 'parity' },
  // Calendrier : grain JOUR hors moteur de cross-filter au clic (17-2/17-4) ⇒ drill 'na' (LECTURE
  // SEULE par design, AC7). story 18-59 — chip DÉSORMAIS à parité : les DONNÉES deviennent réactives
  // (temporel client pur + re-query/tout-ou-rien discriminant) ⇒ entrée non vide dans
  // FICHE_STAT_AXIS_NATURE (temporal/anneeSelect/groupe/LR/réglo en `F`). L'ancienne justif « l'axe ne
  // re-dérive rien » est VOIDÉE : le mois filtre réellement les jours (décision B).
  calendarObs: { drilldown: 'na', chip: 'parity', adminExpose: 'parity', chartMenu: 'parity' },

  // ── Promues : structure / composition (taxon) — drill câblé 18-10/11, chip livré 18-15 ──
  // story 18-15 — chip à parité : heatmap surligne `temporal`+`groupe` (axe `groupe` ajouté) ;
  // sunburst/treemap exposent le drill `taxo` possédé (nature surlignage). Entrées dans FICHE_STAT_AXIS_NATURE.
  heatmapGroupe: { drilldown: 'parity', chip: 'parity', adminExpose: 'parity', chartMenu: 'parity' },
  // story 18-47 — groupes (circle-packing) porté à PARITÉ STRICTE (taxon-only) : drill `groupe` câblé
  // (`promotedSelect('groupes', true)` → `heavyChartSelectionToFicheFilterEvent` group2→groupe, prouvé G2) ;
  // chip à parité (entrée `groupes` dans FICHE_STAT_AXIS_NATURE) ; pilotable admin + chipset
  // (gate `minRang:'phylum'` + gate cardinalité runtime — masqué classe/ordre/famille et phylum mono-groupe).
  groupes: { drilldown: 'parity', chip: 'parity', adminExpose: 'parity', chartMenu: 'parity' },
  // story 18-55 — pieGroupes (camembert) porté à PARITÉ STRICTE (taxon-only), JUMEAU quasi-clone de
  // `groupes` : drill `groupe` câblé (`promotedSelect('pieGroupes', true)` → `heavyChartSelectionToFiche
  // FilterEvent` group2→groupe, prouvé G2) ; chip à parité (entrée `pieGroupes` dans FICHE_STAT_AXIS_NATURE) ;
  // pilotable admin + chipset (gate `minRang:'phylum'` + cardinalité runtime — masqué classe/ordre/famille
  // et phylum mono-groupe). defaultVisible:false (anti-doublon avec `groupes`/sunburst/treemap).
  pieGroupes: { drilldown: 'parity', chip: 'parity', adminExpose: 'parity', chartMenu: 'parity' },
  // story 18-50 — swarmplotEspeces (swarm) porté à PARITÉ STRICTE (taxon-only), JUMEAU de `groupes` :
  // drill `groupe` câblé (`promotedSelect('swarmplotEspeces', true)` → `heavyChartSelectionToFicheFilterEvent`
  // group2→groupe, prouvé G2) ; chip à parité (entrée `swarmplotEspeces` dans FICHE_STAT_AXIS_NATURE) ;
  // pilotable admin + chipset (gate `minRang:'phylum'` + cardinalité runtime — masqué classe/ordre/famille).
  swarmplotEspeces: { drilldown: 'parity', chip: 'parity', adminExpose: 'parity', chartMenu: 'parity' },
  sunburstTaxo: { drilldown: 'parity', chip: 'parity', adminExpose: 'parity', chartMenu: 'parity' },
  treemapTaxo: { drilldown: 'parity', chip: 'parity', adminExpose: 'parity', chartMenu: 'parity' },

  // ── Promues : statuts de conservation (taxon) ────────────────────────────────
  listesRouges: { drilldown: 'parity', chip: 'parity', adminExpose: 'parity', chartMenu: 'parity' },
  statutsReglementaires: { drilldown: 'parity', chip: 'parity', adminExpose: 'parity', chartMenu: 'parity' },
  // story 18-15 — chip à parité : waffle RE-DÉRIVE comme listesRouges (set complet) ; sankey/bump
  // exposent le drill `listeRouge` possédé (surlignage, badge cohabite avec l'unfilteredHint statique, §D).
  waffleStatuts: { drilldown: 'parity', chip: 'parity', adminExpose: 'parity', chartMenu: 'parity' },
  sankeyGroupesStatuts: { drilldown: 'parity', chip: 'parity', adminExpose: 'parity', chartMenu: 'parity' },
  bumpStatutsLR: { drilldown: 'parity', chip: 'parity', adminExpose: 'parity', chartMenu: 'parity' },
  // story 18-52 — chordStatuts (Groupes × Statuts LR) porté à PARITÉ STRICTE (taxon-only) : DEUX drills
  // câblés (`promotedSelect('chordStatuts', true)` → arc groupe `{dim:'group2'}`→axe `groupe`, arc LR
  // `{dim:'redListCategory'}`→axe `listeRouge`, ruban = les deux — prouvé G2) ; chip à parité (entrée
  // `chordStatuts` à DEUX `S` dans FICHE_STAT_AXIS_NATURE) ; pilotable admin + chipset (gate `minRang:'phylum'`
  // + cardinalité group2 runtime + hasStatuts compose — masqué classe/ordre/famille et mono-group2/sans-LR).
  chordStatuts: { drilldown: 'parity', chip: 'parity', adminExpose: 'parity', chartMenu: 'parity' },
  // story 18-45 — classement des familles porté à PARITÉ STRICTE : drill `taxo` câblé
  // (`promotedSelect('bumpFamilles')` → `chartSelectionToFicheFilterEvent` famille→taxo, prouvé G2) ;
  // chip à parité (entrée `bumpFamilles` dans FICHE_STAT_AXIS_NATURE) ; pilotable admin + chipset
  // (gate `minRang:'ordre'` — masqué fiche famille, visible dès l'ordre).
  bumpFamilles: { drilldown: 'parity', chip: 'parity', adminExpose: 'parity', chartMenu: 'parity' },
  // story 18-46 — évolution des familles (streamgraph VOLUME) portée à PARITÉ STRICTE comme son
  // jumeau bumpFamilles : drill `taxo` (famille→taxo) ; chip à parité (FICHE_STAT_AXIS_NATURE) ;
  // pilotable admin + chipset (gate `minRang:'ordre'`).
  areaBumpFamilles: { drilldown: 'parity', chip: 'parity', adminExpose: 'parity', chartMenu: 'parity' },
  // story 18-53 — évolution des groupes (stream group2_inpn × année) portée à PARITÉ STRICTE (miroir
  // groupes/heatmapGroupe) : drill `groupe` câblé (clic légende → `promotedSelect('evolutionGroupes', true)`
  // → `heavyChartSelectionToFicheFilterEvent` `{dim:'group2'}` → axe `groupe`, prouvé G2) ; chip à parité
  // (entrée `evolutionGroupes` dans FICHE_STAT_AXIS_NATURE) ; pilotable admin + chipset (double gate
  // `minRang:'phylum'` + cardinalité group2 ≥ 2 — masqué classe/ordre/famille et phylum mono-groupe).
  evolutionGroupes: { drilldown: 'parity', chip: 'parity', adminExpose: 'parity', chartMenu: 'parity' },
  // story 18-49 — richesse vs abondance (scatter famille) portée à PARITÉ STRICTE comme bumpFamilles :
  // drill `taxo` (clic point famille→taxo via `promotedSelect('scatterRichesse')`) ; chip à parité
  // (entrée `scatterRichesse` dans FICHE_STAT_AXIS_NATURE) ; pilotable admin + chipset (gate
  // `minRang:'ordre'` + cardinalité famille ≥ 2 — masqué fiche famille et taxon mono-famille).
  scatterRichesse: { drilldown: 'parity', chip: 'parity', adminExpose: 'parity', chartMenu: 'parity' },
  // story 18-56 — top espèces (barres, taxon-only) — COPIE EXACTE de `fiche.especes` : `drilldown:'na'`
  // (le clic NAVIGUE vers `/espece/[cd_ref]` via `router.push`, il ne DRILLE pas un cube — règle d'or
  // A6 « naviguer ≠ filtrer » ; divergence parité ASSUMÉE vs territoire qui filtre `selectedEspece`,
  // différence d'INTENTION) ; `chip:'parity'` (re-dérive sur tous les axes, pastille via l'entrée
  // `topEspeces` de FICHE_STAT_AXIS_NATURE) ; `adminExpose:'parity'` (pilotable admin + chipset, gate
  // cardinalité espèce ≥ 2). Le test G2 ne réclame AUCUN geste de drill (`drilldown:'na'`, ≠ scatterRichesse).
  topEspeces: { drilldown: 'na', chip: 'parity', adminExpose: 'parity', chartMenu: 'parity' },
  // story 18-51 — profil biodiversité (radar familles, taxon-only) DISPLAY-ONLY : `drilldown:'na'`
  // (le radar territoire n'émet AUCUN filtre — capacité structurellement inapplicable, comme
  // `fiche.kpi`/`fiche.map`) ; `chip:'parity'` (re-dérive sur tous les axes, pastille livrée via
  // l'entrée `radarComparaison` de FICHE_STAT_AXIS_NATURE) ; `adminExpose:'parity'` (pilotable admin +
  // chipset, gate `minRang:'ordre'`). Modèle EXACT de `fiche.kpi`/`fiche.map`. [Δ#1]
  radarComparaison: { drilldown: 'na', chip: 'parity', adminExpose: 'parity', chartMenu: 'parity' },
  // story 18-54 — fraîcheur des connaissances (entonnoir espèces distinctes, taxon-only) DISPLAY-ONLY :
  // RE-TRAVAIL du stub 16-8 (observations statique) vers la parité espèces re-dérivée du grain.
  // `drilldown:'na'` (le funnel reste display-only en fiche — le filtre temporel fiche est discret, aucun
  // `onSelect` ; ∈ OPTIN_VERBATIM_READONLY_KEYS) ; `chip:'parity'` (re-dérive sur les axes NON-année,
  // pastille livrée via l'entrée `funnelFraicheur` de FICHE_STAT_AXIS_NATURE) ; `adminExpose:'parity'`
  // (pilotable admin + chipset, opt-in `defaultVisible:false`, pas de `minRang`). Modèle de `radarComparaison`.
  funnelFraicheur: { drilldown: 'na', chip: 'parity', adminExpose: 'parity', chartMenu: 'parity' },

  // ── Blocs éditoriaux (axe `none` : ni drill ni chip) ─────────────────────────
  // `chartMenu:'na'` : montés HORS `FichePromotedChartCard` (kind `'editorial'`) ⇒ AUCUN menu
  // d'options projeté (la projection `ficheChartTarget` ne PROJETTE jamais de clé éditoriale, AC3).
  // story v3-s1 — Capsule « Le saviez-vous ? » devenue éditoriale (ex-bloc câblé en dur) : même
  // profil que les autres éditoriaux (axe `none`, hors chipset, hors menu graphique, pilotable admin).
  'fiche.capsule': { drilldown: 'na', chip: 'na', adminExpose: 'parity', chartMenu: 'na' },
  'fiche.positionTaxo': { drilldown: 'na', chip: 'na', adminExpose: 'parity', chartMenu: 'na' },
  'fiche.apropos': { drilldown: 'na', chip: 'na', adminExpose: 'parity', chartMenu: 'na' },
  'fiche.repartitionMonde': { drilldown: 'na', chip: 'na', adminExpose: 'parity', chartMenu: 'na' },
  'fiche.galeriePhotos': { drilldown: 'na', chip: 'na', adminExpose: 'parity', chartMenu: 'na' },

  // ── Table descendante (navigation + filtrage de contenu) ─────────────────────
  // story 18-33 (AC2/AC6) — chip 'parity' : la liste re-dérive désormais via le MOTEUR
  // (`especesFromRows` → `filterRows` COMPLET) sur tous les axes (entrée non vide dans
  // FICHE_STAT_AXIS_NATURE). `drilldown` reste 'na' (la table NAVIGUE via FicheTaxonLink,
  // elle ne DRILLE pas un cube — règle d'or A6 : naviguer ≠ filtrer).
  // `chartMenu:'na'` (story 19-6, AC3) : table descendante montée hors `FichePromotedChartCard`,
  // navigation ≠ menu graphique — pas de projection menu.
  'fiche.especes': { drilldown: 'na', chip: 'parity', adminExpose: 'parity', chartMenu: 'na' },
}

/** Les 4 champs de parité, dans l'ordre d'affichage du compteur. */
export const PARITY_FIELDS = ['drilldown', 'chip', 'adminExpose', 'chartMenu'] as const
export type ParityField = (typeof PARITY_FIELDS)[number]

/** Statistique d'un champ (compteur de dette, AC5). `reasons` = clés différées → raison. */
export interface FieldStat {
  parity: number
  deferred: number
  na: number
  total: number
  reasons: Array<{ key: string; reason: string }>
}

function statForField(field: ParityField): FieldStat {
  let parity = 0
  let deferred = 0
  let na = 0
  const reasons: Array<{ key: string; reason: string }> = []
  for (const [key, row] of Object.entries(FICHE_PARITY_CONTRACT)) {
    const cell = row[field]
    if (cell === 'parity') parity++
    else if (cell === 'na') na++
    else {
      deferred++
      reasons.push({ key, reason: cell.deferred })
    }
  }
  return { parity, deferred, na, total: parity + deferred + na, reasons }
}

/**
 * Compteur de dette PUR (AC5) — récapitulatif par champ (`parité X/N · différé Y/N · n/a Z/N`)
 * + la liste des raisons différées. Testable hors navigateur ; le `console.info` formaté vit
 * dans le test (les tests Vitest ne passent pas par `build:prod` ⇒ le log survit).
 */
export function ficheParitySummary(): Record<ParityField, FieldStat> {
  return {
    drilldown: statForField('drilldown'),
    chip: statForField('chip'),
    adminExpose: statForField('adminExpose'),
    chartMenu: statForField('chartMenu'),
  }
}
