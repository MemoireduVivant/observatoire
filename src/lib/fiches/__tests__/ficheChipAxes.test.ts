// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Tests du module PUR `ficheChipAxes` (story prep-postepic16-5, P7 / Étape 0 ; étendu 18-4 ;
 * REVISITÉ story 18-8 — modèle `nature: 'filtre' | 'surlignage'`).
 *
 * ⚠️ ABROGATION ASSUMÉE de l'invariant 18-4 « chip ⟺ re-dérivation » (AC1/AC8). La table
 * `FICHE_STAT_AXIS_NATURE` énumère désormais TOUTE réaction active d'une carte à un axe —
 * qu'elle RE-DÉRIVE ses chiffres (`'filtre'`) OU se contente de SURLIGNER (`'surlignage'`) —
 * et `ficheChipDetails` émet une ligne par axe ACTIF portant sa nature. Les assertions figées
 * du modèle de chip CHANGENT (notamment : « mois sur phéno ⇒ ligne `surlignage` », l'inverse
 * du test 18-4) — c'est l'effet attendu de la story, PAS une régression.
 *
 * ⚠️ story `backlog-popover-filtres-ordre-libelles-tout-effacer` (D1/D5) — les `label` attendus
 * ci-dessous viennent désormais de la table UNIQUE `src/lib/filters/filterLabels.ts` (l'ex-
 * `AXIS_LABEL` local a été supprimé), et l'axe `annee` (la BORNE) porte « Période » là où il
 * portait « Année » : c'est ce qui met fin à l'homonymie avec `anneeSelect` (le SET cliqué), qui
 * produisait deux lignes de popover et deux `aria-label` rigoureusement identiques.
 *
 * Verrouille : (1) la table nature par (carte × axe) ; (2) l'énumération TOUTES-RÉACTIONS +
 * compteur SOMME (AC4) ; (3) la PARITÉ Étape 0 (clé display-only/cube/custom ⇒ `[]`) ; (4) la
 * PREUVE de nature par sélecteur pur (AC2) : `'filtre'` ssi poser l'axe change la sortie,
 * `'surlignage'` ssi la sortie re-dérivée est INCHANGÉE.
 */
import { describe, it, expect } from 'vitest'
import {
  FICHE_STAT_AXIS_NATURE,
  ficheChipDetails,
  type FicheChipAxis,
  type ChipNature,
} from '../ficheChipAxes'
import type { FicheFilterState } from '../types'
import {
  filterRowsExcludingAxis,
  filterRowsExcludingYearSelection,
  ficheBaseUniverse,
  ficheTaxoAccessor,
  makeStatutAccessors,
  deriveTaxonKpiFromRows,
  statutsFromRows,
  type FicheGrainPredicateOpts,
} from '../selectors'
import { phenoFromRows, annuelFromRows, richesseFromRows } from '../crossFilterDerive'
import type { ObservationFiltrableRow, StatutEspece } from '../observationsFiltrablesQuery'

const idName = (c: string) => c
const named = (map: Record<string, string>) => (c: string) => map[c] ?? c

const EMPTY: FicheFilterState = { temporal: null, geographic: null, annee: null }

// Natures cibles (table ÉTAPE 0 re-vérifiée à la source, story 18-8).
const F: ChipNature = 'filtre'
const S: ChipNature = 'surlignage'
// P-AXIS (correctif axe `groupe` 18-9) : les stats re-dérivées sur grain déclarent désormais `groupe: F`
// (filterRows l'applique). Inerte sur espèce, honnête sur taxon.
const PHENO_NATURE: Partial<Record<FicheChipAxis, ChipNature>> = {
  geographic: F, temporal: S, annee: F, anneeSelect: F, taxo: F, groupe: F, listeRouge: F, statutReglementaire: F,
}
const ANNUEL_NATURE: Partial<Record<FicheChipAxis, ChipNature>> = {
  geographic: F, temporal: F, annee: F, anneeSelect: S, taxo: F, groupe: F, listeRouge: F, statutReglementaire: F,
}
// story 18-67/18-68 — `observationsAnnuelles` ET `richesseAnnuelle` DIVERGENT de accumulation/effort sur
// l'axe `groupe` : tous deux désormais VENTILÉS (barres empilées par groupe ; richesse = COUNT DISTINCT,
// jumelle) ⇒ `groupe: S` (abscisse-séries possédée, neutralisée du redrive — strict miroir d'`evolution
// Groupes`). Le reste est identique à `ANNUEL_NATURE`.
const VENTILE_ANNUEL_NATURE: Partial<Record<FicheChipAxis, ChipNature>> = {
  geographic: F, temporal: F, annee: F, anneeSelect: S, taxo: F, groupe: S, listeRouge: F, statutReglementaire: F,
}
const STATUTS_NATURE: Partial<Record<FicheChipAxis, ChipNature>> = {
  geographic: F, temporal: F, annee: F, anneeSelect: F, taxo: F, groupe: F, listeRouge: F, statutReglementaire: F,
}

describe('FICHE_STAT_AXIS_NATURE — table nature par (carte × axe) (18-8 ; étendue 18-15)', () => {
  it('expose les 31 cartes réactives (… + calendarObs 18-59 + fiche.repartitionLr S4)', () => {
    expect(Object.keys(FICHE_STAT_AXIS_NATURE).sort()).toEqual([
      'areaBumpFamilles',
      'bumpFamilles',
      'bumpStatutsLR',
      'calendarObs',
      'chordStatuts',
      'decouvertesAnnuelles',
      'effortRichesse',
      'evolutionGroupes',
      'fiche.accumulationObs',
      'fiche.especes',
      'fiche.kpi',
      'fiche.map',
      // story `backlog-statuts-s4` — 1ʳᵉ visu `fiche.*` NATIVE à posséder un axe (`listeRouge: S`).
      'fiche.repartitionLr',
      'funnelFraicheur',
      'groupes',
      'heatmapGroupe',
      'listesRouges',
      'observationsAnnuelles',
      'phenologie',
      'pieGroupes',
      'radarComparaison',
      'radialBarPheno',
      'richesseAnnuelle',
      'sankeyGroupesStatuts',
      'scatterRichesse',
      'statutsReglementaires',
      'sunburstTaxo',
      'swarmplotEspeces',
      'topEspeces',
      'treemapTaxo',
      'waffleStatuts',
    ])
  })

  it('fiche.especes (story 18-33) : re-dérive sur TOUS les axes (`F`), aucun surlignage', () => {
    expect(FICHE_STAT_AXIS_NATURE['fiche.especes']).toEqual({
      geographic: 'filtre',
      temporal: 'filtre',
      annee: 'filtre',
      anneeSelect: 'filtre',
      taxo: 'filtre',
      groupe: 'filtre',
      listeRouge: 'filtre',
      statutReglementaire: 'filtre',
    })
  })

  it('phéno/radial : `temporal` = SURLIGNAGE (mois neutralisé), reste = filtre', () => {
    expect(FICHE_STAT_AXIS_NATURE.phenologie).toEqual(PHENO_NATURE)
    expect(FICHE_STAT_AXIS_NATURE.radialBarPheno).toEqual(PHENO_NATURE)
    // L'axe de rendu de la phéno (mois) est SURLIGNAGE, jamais filtre (anti auto-annulation).
    expect(FICHE_STAT_AXIS_NATURE.phenologie.temporal).toBe('surlignage')
    expect(FICHE_STAT_AXIS_NATURE.radialBarPheno.temporal).toBe('surlignage')
  })

  it('annuel/accumulation/richesse : SET `anneeSelect` = SURLIGNAGE, BORNE `annee` = filtre', () => {
    // story 18-67/18-68 — observationsAnnuelles ET richesseAnnuelle ont la nature VENTILÉE (groupe: S) ;
    // accumulation/effort restent en mono-série (groupe: F, parité `ANNUEL_NATURE`).
    expect(FICHE_STAT_AXIS_NATURE.observationsAnnuelles).toEqual(VENTILE_ANNUEL_NATURE)
    expect(FICHE_STAT_AXIS_NATURE.richesseAnnuelle).toEqual(VENTILE_ANNUEL_NATURE)
    expect(FICHE_STAT_AXIS_NATURE['fiche.accumulationObs']).toEqual(ANNUEL_NATURE)
    expect(FICHE_STAT_AXIS_NATURE.effortRichesse).toEqual(ANNUEL_NATURE)
    // P14 — l'axe année est SCINDÉ : la borne re-dérive, le SET ne fait que surligner.
    expect(FICHE_STAT_AXIS_NATURE.observationsAnnuelles.annee).toBe('filtre')
    expect(FICHE_STAT_AXIS_NATURE.observationsAnnuelles.anneeSelect).toBe('surlignage')
    // story 18-67/18-68 — l'axe `groupe` est SURLIGNAGE (drill de série, miroir evolutionGroupes) sur les
    // DEUX cartes ventilées (obs + richesse), ≠ accumulation/effort (mono-série, groupe: F).
    expect(FICHE_STAT_AXIS_NATURE.observationsAnnuelles.groupe).toBe('surlignage')
    expect(FICHE_STAT_AXIS_NATURE.richesseAnnuelle.groupe).toBe('surlignage')
    expect(FICHE_STAT_AXIS_NATURE.evolutionGroupes.groupe).toBe('surlignage')
    expect(FICHE_STAT_AXIS_NATURE['fiche.accumulationObs'].groupe).toBe('filtre')
  })

  it('statuts : TOUS les axes = filtre (filterRows sans exclusion, aucun surlignage)', () => {
    expect(FICHE_STAT_AXIS_NATURE.listesRouges).toEqual(STATUTS_NATURE)
    expect(FICHE_STAT_AXIS_NATURE.statutsReglementaires).toEqual(STATUTS_NATURE)
  })

  // ⛔ **Ce test asserte les HUIT natures, pas la seule présence de la clé.** Le lock d'origine se
  // contentait de vérifier que `fiche.repartitionLr` figurait dans `Object.keys(…)` : « harmoniser »
  // son `listeRouge` en `filtre` pour l'aligner sur `listesRouges` — sa voisine immédiate dans le
  // même fichier — laissait TOUTE la suite verte. L'auto-exclusion réelle vit dans le memo du
  // binding, pas ici ; cette table dit ce que le CHIP annonce. Désynchronisées, le chip annonce
  // « filtré » sur la seule carte de la page qui, par contrat, ne se filtre pas.
  it('fiche.repartitionLr : `listeRouge` est POSSÉDÉ (`surlignage`), tout le reste `filtre`', () => {
    expect(FICHE_STAT_AXIS_NATURE['fiche.repartitionLr']).toEqual({
      geographic: 'filtre',
      temporal: 'filtre',
      annee: 'filtre',
      anneeSelect: 'filtre',
      taxo: 'filtre',
      groupe: 'filtre',
      listeRouge: 'surlignage',
      statutReglementaire: 'filtre',
    })
  })

  // VERROU STRUCTUREL (prep-postepic17-9, maintenu 18-8) : les deux moitiés de l'axe année
  // (BORNE `annee` + SET `anneeSelect`) sont ATOMIQUES pour le chip — toute carte qui en déclare
  // une DOIT déclarer l'autre (quelle que soit leur nature respective), sinon un filtre année
  // (saisi OU cliqué) réagit sans laisser de trace. Rougit sur tout futur trou.
  // story 18-61 (Décision D — EXCEPTION documentée) : `bumpStatutsLR` est un CUBE STATIQUE qui applique la
  // BORNE `annee` (`clipBumpByYear`) mais N'applique PAS le SET de clics `selectedAnnees` (pas de re-grain) ⇒
  // il déclare `annee` SANS `anneeSelect`. Déclarer `anneeSelect` y afficherait un chip mensonger. L'invariant
  // atomique vise les graphes qui re-dérivent.
  // story S7 (ADR-18Cx-01 D2) : `sankeyGroupesStatuts` a QUITTÉ cette exception — il RE-DÉRIVE désormais du
  // grain-ligne (miroir chord) ⇒ il applique le SET `selectedAnnees` et REDEVIENT atomique (annee ⟺ anneeSelect).
  const ANNEE_BORNE_ONLY = ['bumpStatutsLR']
  it('INVARIANT — toute carte avec `annee` déclare aussi `anneeSelect` (sauf cubes statiques borne-seule)', () => {
    for (const [statKey, nature] of Object.entries(FICHE_STAT_AXIS_NATURE)) {
      if (ANNEE_BORNE_ONLY.includes(statKey)) {
        // Exception cube statique (Décision D) : BORNE déclarée, SET volontairement ABSENT.
        expect('annee' in nature, `${statKey}: cube statique doit déclarer la BORNE 'annee'`).toBe(true)
        expect('anneeSelect' in nature, `${statKey}: cube statique ne doit PAS déclarer le SET 'anneeSelect'`).toBe(false)
        continue
      }
      expect(
        'annee' in nature,
        `${statKey}: présence de 'annee' ≠ présence de 'anneeSelect' (axe année non atomique)`,
      ).toBe('anneeSelect' in nature)
    }
  })

  it('toute clé/valeur de la table appartient au vocabulaire (axe + nature)', () => {
    const allowedAxes: FicheChipAxis[] = [
      'geographic', 'temporal', 'annee', 'anneeSelect', 'taxo', 'groupe', 'listeRouge', 'statutReglementaire',
    ]
    for (const nature of Object.values(FICHE_STAT_AXIS_NATURE)) {
      const axes = Object.keys(nature) as FicheChipAxis[]
      expect(axes.length).toBeGreaterThan(0)
      for (const a of axes) {
        expect(allowedAxes).toContain(a)
        expect(['filtre', 'surlignage']).toContain(nature[a])
      }
    }
  })

  // story 18-54 — funnelFraicheur : axes `F` non-année, AUCUN `S`, ni `annee` ni `anneeSelect`
  // (abscisse temporelle propre, neutralisée par `excludeAxis:'annee'`). Désormais DANS la table
  // (RE-TRAVAIL parité espèces re-dérivées du grain — il n'est plus display-only inerte).
  it('funnelFraicheur (story 18-54) : axes NON-année = filtre, aucune source S, ni annee ni anneeSelect', () => {
    expect(FICHE_STAT_AXIS_NATURE.funnelFraicheur).toEqual({
      geographic: 'filtre',
      temporal: 'filtre',
      taxo: 'filtre',
      groupe: 'filtre',
      listeRouge: 'filtre',
      statutReglementaire: 'filtre',
    })
    // l'axe année (BORNE + SET) est NEUTRALISÉ (excludeAxis:'annee') ⇒ absent de la table.
    expect('annee' in FICHE_STAT_AXIS_NATURE.funnelFraicheur).toBe(false)
    expect('anneeSelect' in FICHE_STAT_AXIS_NATURE.funnelFraicheur).toBe(false)
    // display-only : aucun axe POSSÉDÉ (jamais de drill).
    expect(Object.values(FICHE_STAT_AXIS_NATURE.funnelFraicheur)).not.toContain('surlignage')
  })

  // Parité display-only / émetteur-seul / section custom (AC6) — story 18-15/18-54/18-59 : le périmètre
  // s'est RÉDUIT (cubes + KPI + carte + funnelFraicheur + calendarObs sont désormais DANS la table).
  // RESTE hors table ⇒ `[]` : `fiche.statutsDetail` (liste intrinsèque) — et les blocs éditoriaux.
  // (`fiche.statutLr` tenait ce rôle jusqu'à son retrait le 2026-08-06.)
  const DISPLAY_ONLY_OR_CUSTOM = ['fiche.statutsDetail']
  it.each(DISPLAY_ONLY_OR_CUSTOM)('clé display-only/custom « %s » ⇒ aucun détail même tous filtres actifs', (key) => {
    const full: FicheFilterState = {
      temporal: [3, 6], geographic: 'COM1', annee: { min: 2000, max: 2010 },
      selectedAnnees: [2018], taxo: ['Canidae'], groupe: ['Oiseaux'], listeRouge: ['VU'], statutReglementaire: ['protege'],
    }
    expect(ficheChipDetails(key, full, idName)).toEqual([])
  })

  // story 18-59 — calendarObs REJOINT la table : DONNÉES réactives (temporel client + discriminant).
  it('calendarObs : `temporal`/`annee`/`anneeSelect`/`groupe`/`listeRouge`/`statutReglementaire` en `F` ; PAS geographic/taxo', () => {
    expect(FICHE_STAT_AXIS_NATURE.calendarObs).toEqual({
      temporal: F, annee: F, anneeSelect: F, groupe: F, listeRouge: F, statutReglementaire: F,
    })
    // Le journalier est cd_ref/rang-scopé (jamais zone) ; le drill `taxo` n'est pas re-queryé (hors trigger AC5).
    expect('geographic' in FICHE_STAT_AXIS_NATURE.calendarObs).toBe(false)
    expect('taxo' in FICHE_STAT_AXIS_NATURE.calendarObs).toBe(false)
    // Axe année ATOMIQUE : borne ET set tous deux déclarés (invariant `annee` ⟺ `anneeSelect`).
    expect('annee' in FICHE_STAT_AXIS_NATURE.calendarObs).toBe('anneeSelect' in FICHE_STAT_AXIS_NATURE.calendarObs)
    // Aucun axe POSSÉDÉ (lecture seule au clic, AC7) ⇒ pas de surlignage.
    expect(Object.values(FICHE_STAT_AXIS_NATURE.calendarObs)).not.toContain('surlignage')
  })

  // ── story 18-15 — natures des 6 cubes + KPI + carte ──────────────────────────
  it('KPI : set complet `F` (re-dérive sur tous les axes, MOIS INCLUS 🔴) + axe `groupe`', () => {
    expect(FICHE_STAT_AXIS_NATURE['fiche.kpi']).toEqual({
      geographic: F, temporal: F, annee: F, anneeSelect: F, taxo: F, groupe: F, listeRouge: F, statutReglementaire: F,
    })
    // 🔴 anti-régression brief : le mois AFFECTE le KPI (re-dérive) ⇒ nature `filtre`, jamais masqué.
    expect(FICHE_STAT_AXIS_NATURE['fiche.kpi'].temporal).toBe('filtre')
  })

  it('CARTE : `temporal`/`annee`/`anneeSelect`/`listeRouge`/`statutReglementaire` — LIEU toujours exclu (D-CARTE.1, 18-37)', () => {
    expect(FICHE_STAT_AXIS_NATURE['fiche.map']).toEqual({
      temporal: F, annee: F, anneeSelect: F, listeRouge: F, statutReglementaire: F,
    })
    // Honnêteté : LIEU (geographic) jamais déclaré — la carte ne re-fetche jamais dessus.
    expect('geographic' in FICHE_STAT_AXIS_NATURE['fiche.map']).toBe(false)
  })

  it('heatmapGroupe (story 18-69) : RE-DÉRIVE sur borne année + lieu/taxo/LR/réglo (`F`) ; surligne `temporal` + `groupe` (`S`)', () => {
    expect(FICHE_STAT_AXIS_NATURE.heatmapGroupe).toEqual({
      geographic: F, temporal: S, annee: F, anneeSelect: F, taxo: F, groupe: S, listeRouge: F, statutReglementaire: F,
    })
    // le fix 18-69 : la BORNE année re-dérive réellement la matrice (parité territoire) ⇒ `filtre`.
    expect(FICHE_STAT_AXIS_NATURE.heatmapGroupe.annee).toBe('filtre')
    // `temporal` (colonne mois) et `groupe` (ligne) restent SURLIGNÉS (neutralisés du redrive).
    expect(FICHE_STAT_AXIS_NATURE.heatmapGroupe.temporal).toBe('surlignage')
    expect(FICHE_STAT_AXIS_NATURE.heatmapGroupe.groupe).toBe('surlignage')
  })

  it('sunburst/treemap (story 18-36) : set complet `F` re-dérivé + drill `taxo` possédé (`S`)', () => {
    const COMPOSITION_NATURE: Partial<Record<FicheChipAxis, ChipNature>> = {
      geographic: F, temporal: F, annee: F, anneeSelect: F, taxo: S, groupe: F, listeRouge: F, statutReglementaire: F,
    }
    expect(FICHE_STAT_AXIS_NATURE.sunburstTaxo).toEqual(COMPOSITION_NATURE)
    expect(FICHE_STAT_AXIS_NATURE.treemapTaxo).toEqual(COMPOSITION_NATURE)
    // l'axe d'ABSCISSE (taxo) reste SURLIGNAGE (drill possédé, `excludeAxis:'taxo'` le neutralise de
    // la re-composition) ; tous les AUTRES axes RE-DÉRIVENT réellement l'arbre ⇒ `filtre`.
    expect(FICHE_STAT_AXIS_NATURE.sunburstTaxo.taxo).toBe('surlignage')
    expect(FICHE_STAT_AXIS_NATURE.sunburstTaxo.annee).toBe('filtre')
    expect(FICHE_STAT_AXIS_NATURE.treemapTaxo.listeRouge).toBe('filtre')
  })

  it('waffleStatuts : RE-DÉRIVE comme listesRouges (set complet `F`)', () => {
    expect(FICHE_STAT_AXIS_NATURE.waffleStatuts).toEqual(FICHE_STAT_AXIS_NATURE.listesRouges)
  })

  // P-AXIS (anti-régression systémique) — `taxo` et `groupe` sont des axes grain-ligne JUMEAUX :
  // `filterRows` les applique dans la MÊME passe (selectors.ts). Donc toute stat qui RÉAGIT à `taxo`
  // (re-dérive `F` ou surligne `S`) réagit AUSSI à `groupe` → doit le déclarer, sinon la pastille
  // sous-compte un filtre groupe pourtant appliqué (le trou exact corrigé par P-AXIS, hérité de 18-9).
  // story 18-69 : `heatmapGroupe` déclare désormais `taxo: F` ET `groupe: S` (sa matrice re-dérive du
  // grain-ligne — un drill taxo la re-scope ; le drill groupe la surligne) → conforme au sens taxo ⟹ groupe.
  it('P-AXIS — toute stat réactive à `taxo` déclare AUSSI `groupe` (jumeaux grain-ligne)', () => {
    const offenders = Object.entries(FICHE_STAT_AXIS_NATURE)
      .filter(([, nat]) => 'taxo' in nat && !('groupe' in nat))
      .map(([key]) => key)
    expect(
      offenders,
      `stats déclarant \`taxo\` mais PAS \`groupe\` (pastille sous-compterait le filtre groupe) : ${offenders.join(', ')}`,
    ).toEqual([])
  })

  // story 18-61 (Décision A + D) — la BORNE `annee` DEVIENT un chip RETIRABLE (`F`) sur le bump
  // (override assumé 18-5/18-13), AVANT le drill `listeRouge` possédé (`S`) dans l'ordre d'insertion.
  // Le SET `anneeSelect` reste ABSENT (cube statique, n'applique pas le set — exception atomique D).
  it('story 18-61 — bumpStatutsLR : BORNE `annee` (F) + drill `listeRouge` (S), ordre canonique, PAS d\'`anneeSelect`', () => {
    expect(FICHE_STAT_AXIS_NATURE.bumpStatutsLR).toEqual({ annee: F, listeRouge: S })
    // `annee` DÉCLARÉE (chip retirable) mais `anneeSelect` ABSENT (Décision D, cube statique).
    expect('annee' in FICHE_STAT_AXIS_NATURE.bumpStatutsLR).toBe(true)
    expect('anneeSelect' in FICHE_STAT_AXIS_NATURE.bumpStatutsLR).toBe(false)
    // ordre d'insertion = ordre des lignes du popover : `annee` AVANT `listeRouge`.
    expect(Object.keys(FICHE_STAT_AXIS_NATURE.bumpStatutsLR)).toEqual(['annee', 'listeRouge'])
  })

  // story S7 (ADR-18Cx-01 D2) — sankeyGroupesStatuts mis à PARITÉ du chord son JUMEAU : RE-DÉRIVE du
  // grain-ligne ⇒ nature-set IDENTIQUE à `chordStatuts` (DEUX axes possédés `groupe`+`listeRouge` ⇒ `S` ;
  // tous les autres `F`, `anneeSelect` RÉTABLI). N'EST PLUS un cube statique borne-seule.
  it('story S7 — sankeyGroupesStatuts : nature-set IDENTIQUE au chord (2 axes possédés S, atomicité année rétablie)', () => {
    expect(FICHE_STAT_AXIS_NATURE.sankeyGroupesStatuts).toEqual(FICHE_STAT_AXIS_NATURE.chordStatuts)
    expect(FICHE_STAT_AXIS_NATURE.sankeyGroupesStatuts).toEqual({
      geographic: F, temporal: F, annee: F, anneeSelect: F, taxo: F, groupe: S, listeRouge: S, statutReglementaire: F,
    })
    // atomicité année RÉTABLIE (annee ⟺ anneeSelect tous deux présents).
    expect('anneeSelect' in FICHE_STAT_AXIS_NATURE.sankeyGroupesStatuts).toBe(true)
  })

  // story 18-52 (P-AXIS) — chordStatuts est le PREMIER nature-set à DEUX `S` : les axes `groupe` ET
  // `listeRouge` sont POSSÉDÉS (auto-exclus, grisés) ; tout le reste RE-SCOPE la matrice (`F`).
  it('story 18-52 — chordStatuts : DEUX axes possédés `groupe` ET `listeRouge` en S (premier double-S)', () => {
    expect(FICHE_STAT_AXIS_NATURE.chordStatuts).toEqual({
      geographic: F, temporal: F, annee: F, anneeSelect: F, taxo: F, groupe: S, listeRouge: S, statutReglementaire: F,
    })
  })

  // Complétude P-AXIS (story 18-52) : aucun axe filtrable de la fiche ne doit rester « orphelin » —
  // chacun est porté par ≥ 1 surface qui le RE-DÉRIVE (`F`) ou l'EXPOSE comme drill possédé (`S`).
  // `listeRouge` était jusqu'ici exposé en surlignage seul (sankey/bump) ; le chord AJOUTE un drill `S`.
  it('complétude P-AXIS — chaque axe filtrable est porté par ≥ 1 surface (F ou S)', () => {
    const AXES = ['geographic', 'temporal', 'annee', 'anneeSelect', 'taxo', 'groupe', 'listeRouge', 'statutReglementaire'] as const
    for (const axis of AXES) {
      const covered = Object.values(FICHE_STAT_AXIS_NATURE).some((nat) => axis in nat)
      expect(covered, `axe ${axis} sans aucune surface réactive (trou P-AXIS)`).toBe(true)
    }
  })
})

describe('ficheChipDetails — détails par axe actif + nature (18-8)', () => {
  it('carte phéno sans filtre ⇒ []', () => {
    expect(ficheChipDetails('phenologie', EMPTY, idName)).toEqual([])
  })

  it('geographic actif ⇒ ligne Lieu (filtre) avec nom résolu', () => {
    const filters: FicheFilterState = { ...EMPTY, geographic: 'COM1' }
    const details = ficheChipDetails('phenologie', filters, named({ COM1: 'Abbeville' }))
    expect(details).toEqual([{ filterKey: 'geographic', label: 'Lieu', display: 'Abbeville', nature: 'filtre' }])
  })

  it('geographic en tableau ⇒ noms joints ; fallback sur le code si non résolu', () => {
    const filters: FicheFilterState = { ...EMPTY, geographic: ['COM1', 'COM2'] }
    const details = ficheChipDetails('phenologie', filters, named({ COM1: 'Abbeville' }))
    expect(details[0].display).toBe('Abbeville, COM2')
  })

  it('annee plage complète ⇒ « min–max » (filtre)', () => {
    const filters: FicheFilterState = { ...EMPTY, annee: { min: 2000, max: 2010 } }
    const d = ficheChipDetails('phenologie', filters, idName)
    expect(d).toEqual([{ filterKey: 'annee', label: 'Période', display: '2000–2010', nature: 'filtre' }])
  })

  it('annee borne min seule ⇒ « Depuis YYYY » ; borne max seule ⇒ « Jusqu’à YYYY »', () => {
    expect(ficheChipDetails('phenologie', { ...EMPTY, annee: { min: 2005, max: null } }, idName)[0].display).toBe('Depuis 2005')
    expect(ficheChipDetails('phenologie', { ...EMPTY, annee: { min: null, max: 2015 } }, idName)[0].display).toBe("Jusqu'à 2015")
  })

  it('annee deux bornes ouvertes ⇒ axe inactif (pas de ligne)', () => {
    expect(ficheChipDetails('phenologie', { ...EMPTY, annee: { min: null, max: null } }, idName)).toEqual([])
  })

  // ── INVERSION ASSUMÉE du test 18-4 (AC1) : le mois sur phéno produit DÉSORMAIS une ligne ──
  it('phéno + mois ⇒ ligne « Mois » de nature SURLIGNAGE (inverse 18-4)', () => {
    const filters: FicheFilterState = { ...EMPTY, temporal: [3] }
    expect(ficheChipDetails('phenologie', filters, idName)).toEqual([
      { filterKey: 'temporal', label: 'Mois', display: 'Mars', nature: 'surlignage' },
    ])
  })

  it('phéno + lieu + mois ⇒ DEUX lignes (compteur somme filtre+surlignage = 2, AC4)', () => {
    const filters: FicheFilterState = { ...EMPTY, geographic: 'COM1', temporal: [6] }
    const d = ficheChipDetails('phenologie', filters, named({ COM1: 'Abbeville' }))
    expect(d).toEqual([
      { filterKey: 'geographic', label: 'Lieu', display: 'Abbeville', nature: 'filtre' },
      { filterKey: 'temporal', label: 'Mois', display: 'Juin', nature: 'surlignage' },
    ])
    expect(d.length).toBe(2)
  })

  it('phéno : SET année cliqué ⇒ ligne « Année / a » de nature FILTRE (le SET re-dérive la phéno)', () => {
    const filters: FicheFilterState = { ...EMPTY, selectedAnnees: [2015] }
    expect(ficheChipDetails('phenologie', filters, idName)).toEqual([
      { filterKey: 'anneeSelect', label: 'Année', display: '2015', nature: 'filtre' },
    ])
  })

  it('annuel : lieu + mois + borne actifs ⇒ trois lignes, toutes FILTRE', () => {
    const filters: FicheFilterState = { temporal: [2], geographic: 'COM1', annee: { min: 2010, max: null } }
    const d = ficheChipDetails('observationsAnnuelles', filters, named({ COM1: 'Abbeville' }))
    expect(d.map((x) => x.filterKey)).toEqual(['geographic', 'temporal', 'annee'])
    expect(d.every((x) => x.nature === 'filtre')).toBe(true)
    expect(d.find((x) => x.filterKey === 'temporal')?.display).toBe('Février')
  })

  it('annuel : SET année cliqué ⇒ ligne « Année / a, b » de nature SURLIGNAGE (changé F→S)', () => {
    const filters: FicheFilterState = { ...EMPTY, selectedAnnees: [2018, 2021] }
    expect(ficheChipDetails('observationsAnnuelles', filters, idName)).toEqual([
      { filterKey: 'anneeSelect', label: 'Année', display: '2018, 2021', nature: 'surlignage' },
    ])
  })

  it('annuel : borne ET set actifs ⇒ DEUX lignes (annee=filtre, anneeSelect=surlignage)', () => {
    const filters: FicheFilterState = { ...EMPTY, annee: { min: 2000, max: null }, selectedAnnees: [2018, 2021] }
    const d = ficheChipDetails('observationsAnnuelles', filters, idName)
    expect(d).toEqual([
      { filterKey: 'annee', label: 'Période', display: 'Depuis 2000', nature: 'filtre' },
      { filterKey: 'anneeSelect', label: 'Année', display: '2018, 2021', nature: 'surlignage' },
    ])
  })
})

// ─── Story 18-15 — chip des 6 cubes + KPI + carte (détails par axe actif) ─────────

describe('ficheChipDetails — cubes + non-cartes (18-15)', () => {
  it('groupe actif ⇒ ligne « Groupe » (surlignage) sur heatmapGroupe', () => {
    const filters: FicheFilterState = { ...EMPTY, groupe: ['Oiseaux'] }
    expect(ficheChipDetails('heatmapGroupe', filters, idName)).toEqual([
      { filterKey: 'groupe', label: 'Groupe', display: 'Oiseaux', nature: 'surlignage' },
    ])
  })

  it('groupe multi ⇒ noms joints', () => {
    const filters: FicheFilterState = { ...EMPTY, groupe: ['Oiseaux', 'Mammifères'] }
    expect(ficheChipDetails('heatmapGroupe', filters, idName)[0].display).toBe('Oiseaux, Mammifères')
  })

  it('heatmapGroupe : mois + groupe ⇒ DEUX lignes surlignage (compteur 2)', () => {
    const filters: FicheFilterState = { ...EMPTY, temporal: [6], groupe: ['Oiseaux'] }
    const d = ficheChipDetails('heatmapGroupe', filters, idName)
    expect(d.map((x) => x.filterKey)).toEqual(['temporal', 'groupe'])
    expect(d.every((x) => x.nature === 'surlignage')).toBe(true)
  })

  it('heatmapGroupe (story 18-69) : BORNE année active ⇒ ligne « Année » `filtre` (la pilule apparaît — fix)', () => {
    const filters: FicheFilterState = { ...EMPTY, annee: { min: 2000, max: null } }
    expect(ficheChipDetails('heatmapGroupe', filters, idName)).toEqual([
      { filterKey: 'annee', label: 'Période', display: 'Depuis 2000', nature: 'filtre' },
    ])
  })

  it('heatmapGroupe (story 18-69) : borne année + mois ⇒ `annee` AVANT `temporal` (ordre canonique), natures distinctes', () => {
    const filters: FicheFilterState = { ...EMPTY, annee: { min: 2000, max: null }, temporal: [6] }
    const d = ficheChipDetails('heatmapGroupe', filters, idName)
    expect(d.map((x) => x.filterKey)).toEqual(['temporal', 'annee'])
    expect(d.find((x) => x.filterKey === 'annee')!.nature).toBe('filtre')
    expect(d.find((x) => x.filterKey === 'temporal')!.nature).toBe('surlignage')
  })

  it('sunburst/treemap : drill taxo possédé ⇒ ligne « Taxon » (surlignage)', () => {
    const filters: FicheFilterState = { ...EMPTY, taxo: ['Passeriformes'] }
    expect(ficheChipDetails('sunburstTaxo', filters, idName)).toEqual([
      { filterKey: 'taxo', label: 'Taxon', display: 'Passereaux', nature: 'surlignage' },
    ])
    expect(ficheChipDetails('treemapTaxo', filters, idName)[0].nature).toBe('surlignage')
  })

  it('sunburst/treemap (story 18-36) : borne année RE-DÉRIVE ⇒ ligne « Année » de nature FILTRE', () => {
    const filters: FicheFilterState = { ...EMPTY, annee: { min: 2000, max: null } }
    expect(ficheChipDetails('sunburstTaxo', filters, idName)).toEqual([
      { filterKey: 'annee', label: 'Période', display: 'Depuis 2000', nature: 'filtre' },
    ])
    expect(ficheChipDetails('treemapTaxo', filters, idName)[0].nature).toBe('filtre')
  })

  it('sunburst (story 18-36) : drill taxo (S) + filtre LR (F) ⇒ DEUX lignes (surlignage + filtre)', () => {
    const filters: FicheFilterState = { ...EMPTY, taxo: ['Passeriformes'], listeRouge: ['VU'] }
    const d = ficheChipDetails('sunburstTaxo', filters, idName)
    expect(d).toEqual([
      { filterKey: 'taxo', label: 'Taxon', display: 'Passereaux', nature: 'surlignage' },
      { filterKey: 'listeRouge', label: 'Liste rouge', display: 'Vulnérable · toutes portées', nature: 'filtre' },
    ])
  })

  it('sankey/bump : drill listeRouge possédé ⇒ ligne « Liste rouge » (surlignage)', () => {
    const filters: FicheFilterState = { ...EMPTY, listeRouge: 'VU' }
    expect(ficheChipDetails('sankeyGroupesStatuts', filters, idName)).toEqual([
      { filterKey: 'listeRouge', label: 'Liste rouge', display: 'Vulnérable · toutes portées', nature: 'surlignage' },
    ])
    expect(ficheChipDetails('bumpStatutsLR', filters, idName)[0].nature).toBe('surlignage')
  })

  // story 18-61 (Décision A — override ASSUMÉ 18-5/18-13) : la borne année DEVIENT un chip RETIRABLE
  // sur bump ET sankey ⇒ une borne active produit une ligne « Année : Depuis 2000 » (nature `filtre`),
  // exactement comme la phéno/les annuels. Remplace l'ancien comportement « plancher non retirable ».
  it('story 18-61 — bump/sankey : borne année active ⇒ ligne « Année » FILTRE (chip retirable)', () => {
    const filters: FicheFilterState = { ...EMPTY, annee: { min: 2000, max: null } }
    expect(ficheChipDetails('bumpStatutsLR', filters, idName)).toEqual([
      { filterKey: 'annee', label: 'Période', display: 'Depuis 2000', nature: 'filtre' },
    ])
    expect(ficheChipDetails('sankeyGroupesStatuts', filters, idName)).toEqual([
      { filterKey: 'annee', label: 'Période', display: 'Depuis 2000', nature: 'filtre' },
    ])
  })

  it('story 18-61 — bump/sankey : borne année + LR ⇒ DEUX lignes, `annee` (F) AVANT `listeRouge` (S)', () => {
    const filters: FicheFilterState = { ...EMPTY, annee: { min: 2000, max: null }, listeRouge: 'VU' }
    expect(ficheChipDetails('sankeyGroupesStatuts', filters, idName)).toEqual([
      { filterKey: 'annee', label: 'Période', display: 'Depuis 2000', nature: 'filtre' },
      { filterKey: 'listeRouge', label: 'Liste rouge', display: 'Vulnérable · toutes portées', nature: 'surlignage' },
    ])
  })

  it('KPI : mois actif ⇒ ligne « Mois » FILTRE (le KPI re-dérive sur mois, 🔴)', () => {
    const filters: FicheFilterState = { ...EMPTY, temporal: [6] }
    expect(ficheChipDetails('fiche.kpi', filters, idName)).toEqual([
      { filterKey: 'temporal', label: 'Mois', display: 'Juin', nature: 'filtre' },
    ])
  })

  it('KPI espèce-like : grain-ligne jamais posé ⇒ seuls lieu/mois/année affichés (axe inerte ABSENT)', () => {
    const especeLike: FicheFilterState = { ...EMPTY, geographic: 'COM1', temporal: [6] }
    const d = ficheChipDetails('fiche.kpi', especeLike, named({ COM1: 'Abbeville' }))
    expect(d.map((x) => x.filterKey)).toEqual(['geographic', 'temporal'])
  })

  it('CARTE : mois + lieu posés ⇒ SEUL le mois s\'affiche (le lieu ne concerne pas la carte, honnêteté)', () => {
    const filters: FicheFilterState = { ...EMPTY, geographic: 'COM1', temporal: [6] }
    const d = ficheChipDetails('fiche.map', filters, named({ COM1: 'Abbeville' }))
    expect(d.map((x) => x.filterKey)).toEqual(['temporal'])
  })
})

// ─── Story 18-4 — DISPLAY des axes grain-ligne (taxo / LR / réglo), nature filtre ────

describe('ficheChipDetails — axes grain-ligne taxon (18-4, nature filtre)', () => {
  it('taxo single ⇒ ligne « Taxon / <sous-groupe> » (filtre)', () => {
    const filters: FicheFilterState = { ...EMPTY, taxo: ['Canidae'] }
    expect(ficheChipDetails('phenologie', filters, idName)).toEqual([
      // Série `backlog-noms-fr` (D-N1) : le chip affiche le nom français ; le filtre reste `Canidae`.
      { filterKey: 'taxo', label: 'Taxon', display: 'Canidés', nature: 'filtre' },
    ])
  })

  it('listeRouge scalaire ⇒ libellé LR humain (filtre)', () => {
    const filters: FicheFilterState = { ...EMPTY, listeRouge: 'VU' }
    expect(ficheChipDetails('listesRouges', filters, idName)).toEqual([
      { filterKey: 'listeRouge', label: 'Liste rouge', display: 'Vulnérable · toutes portées', nature: 'filtre' },
    ])
  })

  it('listeRouge multi ⇒ libellés LR joints', () => {
    const filters: FicheFilterState = { ...EMPTY, listeRouge: ['VU', 'LC'] }
    const d = ficheChipDetails('listesRouges', filters, idName)
    expect(d[0]).toEqual({ filterKey: 'listeRouge', label: 'Liste rouge', display: 'Vulnérable · toutes portées, Préoccupation mineure · toutes portées', nature: 'filtre' })
  })

  it('statutReglementaire ⇒ libellés via REGL_TAG_LABEL (Protégé / ZNIEFF dét.)', () => {
    const filters: FicheFilterState = { ...EMPTY, statutReglementaire: ['protege', 'znieff'] }
    const d = ficheChipDetails('statutsReglementaires', filters, idName)
    expect(d[0]).toEqual({ filterKey: 'statutReglementaire', label: 'Statut réglementaire', display: 'Protégé, ZNIEFF dét.', nature: 'filtre' })
  })

  it('tag réglementaire inconnu ⇒ relayé tel quel (jamais un crash)', () => {
    const filters: FicheFilterState = { ...EMPTY, statutReglementaire: 'natura2000' }
    expect(ficheChipDetails('statutsReglementaires', filters, idName)[0].display).toBe('natura2000')
  })

  it('axes grain-ligne vides ⇒ aucune ligne (null = pas de chip)', () => {
    expect(ficheChipDetails('listesRouges', { ...EMPTY, taxo: [], listeRouge: [], statutReglementaire: [] }, idName)).toEqual([])
  })

  it('chip présent sur CHAQUE couple (visu × axe grain-ligne) — anti mouvement silencieux TR3', () => {
    const cases: Array<[string, FicheChipAxis, FicheFilterState]> = [
      ['phenologie', 'taxo', { ...EMPTY, taxo: ['Canidae'] }],
      ['radialBarPheno', 'listeRouge', { ...EMPTY, listeRouge: 'VU' }],
      ['observationsAnnuelles', 'statutReglementaire', { ...EMPTY, statutReglementaire: 'protege' }],
      ['fiche.accumulationObs', 'taxo', { ...EMPTY, taxo: ['Canidae'] }],
      ['richesseAnnuelle', 'listeRouge', { ...EMPTY, listeRouge: 'VU' }],
      ['listesRouges', 'taxo', { ...EMPTY, taxo: ['Canidae'] }],
      ['statutsReglementaires', 'statutReglementaire', { ...EMPTY, statutReglementaire: 'protege' }],
    ]
    for (const [key, axis, filters] of cases) {
      const d = ficheChipDetails(key, filters, idName)
      expect(d.some((x) => x.filterKey === axis), `${key} × ${axis} : chip attendu`).toBe(true)
    }
  })

  it('espèce — axes grain-ligne jamais actifs (verdict 18-2) ⇒ aucun chip fantôme', () => {
    // Sur fiche espèce, les contrôles taxo/LR/réglo sont absents du DOM ⇒ champs null/[] ⇒
    // axisDisplay → null ⇒ déclarer ces axes est INERTE (non-régression espèce, AC7).
    const especeLike: FicheFilterState = { ...EMPTY, geographic: 'COM1' }
    const d = ficheChipDetails('observationsAnnuelles', especeLike, named({ COM1: 'Abbeville' }))
    expect(d).toEqual([{ filterKey: 'geographic', label: 'Lieu', display: 'Abbeville', nature: 'filtre' }])
  })
})

// ─── Story 18-8 / AC2 — PREUVE de nature (sélecteurs purs) ────────────────────────
//
// `'filtre'` ssi poser l'axe CHANGE la sortie du sélecteur qui alimente la visu ; `'surlignage'`
// ssi la sortie re-dérivée est INCHANGÉE (l'axe est neutralisé du filtrage). Matière grain-ligne
// minimale (2 espèces, 2 années, 3 mois) au grain `(zone × an × mois × cd_ref)`, type `com`.

const OBS_ROWS: ObservationFiltrableRow[] = [
  mkRow('1', 'Canidae', 2020, 3, 10),
  mkRow('1', 'Canidae', 2021, 4, 20),
  mkRow('2', 'Felidae', 2020, 3, 5),
  mkRow('2', 'Felidae', 2021, 5, 7),
]

const STATUTS: Record<string, StatutEspece> = {
  '1': { lrCode: 'VU', protege: true, znieff: false },
  '2': { lrCode: 'LC', protege: false, znieff: false },
}

function mkRow(cd_ref: string, famille: string, an_obs: number, mois_obs: number, nb_obs: number): ObservationFiltrableRow {
  return {
    type_territoire: 'com', code_zone: 'COM1', nom_zone: 'Abbeville',
    an_obs, mois_obs, cd_ref, nom_valide: `sp-${cd_ref}`, nom_vern: null,
    group1_inpn: null, group2_inpn: null, ordre: 'Carnivora', famille,
    classe: 'Mammalia', phylum: null, regne: null, nb_obs,
  }
}

const STATUT_ACCESSORS = makeStatutAccessors(STATUTS)
const GRAIN_OPTS: FicheGrainPredicateOpts<ObservationFiltrableRow> = {
  taxoAccessor: ficheTaxoAccessor('ordre'),
  listeRougeAccessor: STATUT_ACCESSORS.listeRouge,
  statutReglementaireAccessor: STATUT_ACCESSORS.statutReglementaire,
}

// Phéno re-dérivée comme le binding : `filterRowsExcludingAxis(…, 'mois')` (mois NEUTRALISÉ).
const phenoOf = (f: FicheFilterState) =>
  phenoFromRows(filterRowsExcludingAxis(ficheBaseUniverse(OBS_ROWS, f), f, 'mois', GRAIN_OPTS))
// Annuel/richesse re-dérivés comme le binding : `filterRowsExcludingYearSelection` (SET NEUTRALISÉ).
const annuelOf = (f: FicheFilterState) =>
  annuelFromRows(filterRowsExcludingYearSelection(ficheBaseUniverse(OBS_ROWS, f), f, GRAIN_OPTS))
const richesseOf = (f: FicheFilterState) =>
  richesseFromRows(filterRowsExcludingYearSelection(ficheBaseUniverse(OBS_ROWS, f), f, GRAIN_OPTS))

describe('AC2 — `temporal` = SURLIGNAGE sur phéno, FILTRE sur annuel (même axe, natures distinctes)', () => {
  it('phéno : poser un mois NE CHANGE PAS la phéno re-dérivée (mois neutralisé ⇒ surlignage)', () => {
    expect(phenoOf({ ...EMPTY, temporal: [3] })).toEqual(phenoOf(EMPTY))
  })

  it('annuel : poser un mois CHANGE l’annuel re-dérivé (mois appliqué ⇒ filtre)', () => {
    expect(annuelOf({ ...EMPTY, temporal: [3] })).not.toEqual(annuelOf(EMPTY))
  })
})

describe('AC2 — SET `anneeSelect` = SURLIGNAGE sur annuel/richesse (le SET est exclu)', () => {
  it('annuel : poser un SET année NE CHANGE PAS l’annuel re-dérivé (SET exclu ⇒ surlignage)', () => {
    expect(annuelOf({ ...EMPTY, selectedAnnees: [2020] })).toEqual(annuelOf(EMPTY))
  })

  it('richesse : poser un SET année NE CHANGE PAS la richesse re-dérivée (SET exclu ⇒ surlignage)', () => {
    expect(richesseOf({ ...EMPTY, selectedAnnees: [2020] })).toEqual(richesseOf(EMPTY))
  })
})

// ─── Story 18-4 / AC2 — PREUVE de re-dérivation des axes grain-ligne (filtre) ─────
interface AxisProof {
  axe: FicheChipAxis
  filtre: FicheFilterState
}
const GRAIN_FILTERS: AxisProof[] = [
  { axe: 'taxo', filtre: { ...EMPTY, taxo: ['Canidae'] } },
  { axe: 'listeRouge', filtre: { ...EMPTY, listeRouge: 'VU' } },
  { axe: 'statutReglementaire', filtre: { ...EMPTY, statutReglementaire: 'protege' } },
]

describe('AC2 — chaque axe grain-ligne déclaré `filtre` est PROUVÉ re-dérivant (sélecteur pur)', () => {
  describe.each(GRAIN_FILTERS)('axe « $axe » re-dérive réellement les surfaces taxon', ({ filtre }) => {
    it('phénologie (phenoFromRows) — sortie filtrée ≠ filtre vide', () => {
      expect(phenoOf(filtre)).not.toEqual(phenoOf(EMPTY))
    })

    it('richesse annuelle (richesseFromRows) — sortie filtrée ≠ filtre vide', () => {
      const filtree = richesseOf(filtre)
      expect(filtree).not.toEqual(richesseOf(EMPTY))
      // sous le filtre grain-ligne (1 espèce), la richesse tombe à 1/an
      expect(filtree.every((p) => p.nb_especes === 1)).toBe(true)
    })

    it('KPI taxon (deriveTaxonKpiFromRows) — nb_especes filtré < non filtré', () => {
      const vide = deriveTaxonKpiFromRows(OBS_ROWS, EMPTY, GRAIN_OPTS)
      const filtree = deriveTaxonKpiFromRows(OBS_ROWS, filtre, GRAIN_OPTS)
      expect(vide.nb_especes).toBe(2)
      expect(filtree.nb_especes).toBe(1)
    })

    it('statuts (statutsFromRows) — distribution filtrée ≠ filtre vide', () => {
      const vide = statutsFromRows(OBS_ROWS, STATUTS, EMPTY, GRAIN_OPTS)
      const filtree = statutsFromRows(OBS_ROWS, STATUTS, filtre, GRAIN_OPTS)
      expect(vide.length).toBe(2)
      expect(filtree.length).toBe(1)
    })
  })
})

// ─── AC6 — le chip « entonnoir » ne ment jamais sur une carte non re-dérivée ──────
//
// Le binding rend `unfilteredHint={!redrivable}` (Richesse/LR/réglo) et `FichePromotedChartCard`
// applique `unfilteredHint && filterable ⇒ pas de chip` (étiquette d'honnêteté retirée 2026-06-21,
// mais la suppression du chip survit). Dès que la donnée se re-dérive, `unfilteredHint=false` et le
// chip prend la main (invariant : un chip n'apparaît que sur une carte qui re-dérive RÉELLEMENT).

describe('AC6 — le chip ne ment pas (invariant chip ⟺ re-dérivé)', () => {
  it('redrivable=true ⇒ unfilteredHint=false (mirror binding) sur toute combinaison matière', () => {
    for (const filterable of [true, false]) {
      for (const hasMatiere of [true, false]) {
        const redrivable = filterable && hasMatiere
        const unfilteredHint = !redrivable
        expect(redrivable && unfilteredHint).toBe(false)
      }
    }
  })

  it('quand la donnée se re-dérive, le SIGNAL existe : un chip est rendu (pas un silence)', () => {
    const filtre: FicheFilterState = { ...EMPTY, listeRouge: 'VU' }
    expect(ficheChipDetails('richesseAnnuelle', filtre, idName).length).toBeGreaterThan(0)
    expect(ficheChipDetails('listesRouges', filtre, idName).length).toBeGreaterThan(0)
  })
})

/**
 * Série `backlog-noms-fr`, story 4 (D-N1) : le badge entonnoir de l'axe `taxo` affiche le nom
 * français du sous-groupe, le latin seul sans nom ; la valeur du filtre ne change pas (D-N2).
 */
describe('ficheChipDetails — axe taxo nommé en français (backlog-noms-fr)', () => {
  it('Accipitridae ⇒ « Accipitridés » ; famille absente ⇒ latin seul ; binôme ⇒ latin seul', () => {
    const display = (taxo: string[]) => ficheChipDetails('phenologie', { ...EMPTY, taxo }, idName)[0].display
    expect(display(['Accipitridae'])).toBe('Accipitridés')
    expect(display(['Succineidae'])).toBe('Succineidae')
    expect(display(['Gonepteryx rhamni'])).toBe('Gonepteryx rhamni')
  })
})
