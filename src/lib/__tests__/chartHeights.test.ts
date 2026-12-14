// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Tests `chartHeights.ts` (story prep-postepic16-2) — socle de dimensionnement UNIQUE
 * dérivé du territoire (patron `override ?? territoire ?? défaut`).
 *
 * Verrouille :
 *  - `CHART_HEIGHT_REF` non vide, `base>0 ∧ sm>0`, seedé des valeurs territoire (lock anti-régression).
 *  - `fichePromotedHeight` : dérive du REF, retombe sur le filet {360,360}, zéro override orphelin.
 *  - Diff de domaines `CHART_HEIGHT_REF` ↔ registre fiche promu (alerte renommage silencieux).
 */
import { describe, it, expect } from 'vitest'
import {
  CHART_HEIGHT_REF,
  FICHE_HEIGHT_OVERRIDE,
  FICHE_HEIGHT_FALLBACK,
  fichePromotedHeight,
} from '../chartHeights'
import { FICHE_PROMOTED_KEYS } from '../fiches/registry'

// Partition ATTENDUE des clés promues fiche (story §Périmètre + table « clés promues ») :
// 5 clés dérivent PUREMENT de CHART_HEIGHT_REF (sans override), 1 (calendarObs) a un OVERRIDE
// fiche (story prep-postepic16-3 : +nav barre de pagination), 7 retombent sur le filet {360,360}.
// Ce partage est verrouillé : renommer une clé promue (ex. calendarObs → calendrierObs) la ferait
// tomber EN SILENCE sur {360,360} (régression « ?? 360 muet ») → ce test rougit.
const PROMOTED_IN_REF = [
  'radialBarPheno',
  'treemapTaxo',
  'waffleStatuts',
  'sankeyGroupesStatuts',
  'bumpStatutsLR',
  // story 18-45 — bumpFamilles porté en fiche, hauteur servie depuis REF (480/600), sans override.
  'bumpFamilles',
  // story 18-46 — areaBumpFamilles porté en fiche, hauteur servie depuis REF (480/600), sans override.
  'areaBumpFamilles',
  // story 18-49 — scatterRichesse porté en fiche, hauteur servie depuis REF (480/600), sans override.
  'scatterRichesse',
  // story 18-50 — swarmplotEspeces porté en fiche, hauteur servie depuis REF (480/600), sans override.
  'swarmplotEspeces',
  // story 18-55 — pieGroupes porté en fiche, hauteur servie depuis REF (400/480, la clé EST dans
  // CHART_HEIGHT_REF — l'audit ⑨ de la story se trompait), sans override fiche.
  'pieGroupes',
  // story 18-52 — chordStatuts porté en fiche, hauteur servie depuis REF (480/560), sans override
  // (plancher haut adapté à une matrice dense `full`, note ⑨ — la clé EST dans CHART_HEIGHT_REF).
  'chordStatuts',
  // story 18-54 — funnelFraicheur PLACÉ en fiche (placement omis par 16-8, corrigé), hauteur servie
  // depuis REF (360/400, la clé EST dans CHART_HEIGHT_REF), sans override fiche.
  'funnelFraicheur',
  // story 18-56 — topEspeces porté en fiche, hauteur servie depuis REF (400/480, la clé EST dans
  // CHART_HEIGHT_REF — P15 satisfait), sans override fiche.
  'topEspeces',
  // story 18-57 — effortRichesse porté en fiche, hauteur servie depuis REF (320/400, la clé EST dans
  // CHART_HEIGHT_REF — Décision J), sans override fiche.
  'effortRichesse',
  // story 18-58 — decouvertesAnnuelles porté en fiche, hauteur servie depuis REF (320/400, la clé EST
  // dans CHART_HEIGHT_REF — Décision H), sans override fiche.
  'decouvertesAnnuelles',
]
// Clés promues présentes dans REF MAIS surchargées en fiche (override ≠ valeur territoire).
const PROMOTED_OVERRIDE = ['calendarObs']
const PROMOTED_FILET = [
  'phenologie',
  'observationsAnnuelles',
  'richesseAnnuelle',
  'heatmapGroupe',
  'sunburstTaxo',
  'listesRouges',
  'statutsReglementaires',
  // story 18-47 — groupes : circle-packing `half` SANS REF territoire → filet {360,360}
  // (cohérent avec les voisins du bloc structure heatmapGroupe/sunburstTaxo).
  'groupes',
  // story 18-51 — radarComparaison : radar `half` SANS REF territoire (CHART_HEIGHT_REF absent,
  // Décision H vérifiée) → filet {360,360} (acceptable pour un radar half).
  'radarComparaison',
  // story 18-53 — evolutionGroupes : stream `full` SANS REF territoire (CHART_HEIGHT_REF absent,
  // PROMOTED_OVERRIDE exige une entrée REF — faux ici) → filet {360,360} (cohérent groupes/areaBump année-en-X).
  'evolutionGroupes',
]

describe('CHART_HEIGHT_REF — source unique de hauteur territoire', () => {
  it('est non vide et tout {base,sm} est strictement positif', () => {
    const entries = Object.entries(CHART_HEIGHT_REF)
    expect(entries.length).toBeGreaterThan(0)
    for (const [key, h] of entries) {
      expect(h.base, `${key}.base`).toBeGreaterThan(0)
      expect(h.sm, `${key}.sm`).toBeGreaterThan(0)
    }
  })

  it('seed exact des valeurs territoire actuelles (lock anti-régression)', () => {
    // Valeurs réconciliées des 2 maps inline (ZoneDashboards + ComparisonStatsGrid) :
    // les {base,sm} sont IDENTIQUES entre les 2 copies (seuls préfixe/anomalie/défaut diffèrent).
    expect(CHART_HEIGHT_REF.calendarObs).toEqual({ base: 680, sm: 720 })
    expect(CHART_HEIGHT_REF.radialBarPheno).toEqual({ base: 360, sm: 400 })
    expect(CHART_HEIGHT_REF.treemapTaxo).toEqual({ base: 480, sm: 560 })
    expect(CHART_HEIGHT_REF.waffleStatuts).toEqual({ base: 400, sm: 400 })
    expect(CHART_HEIGHT_REF.sankeyGroupesStatuts).toEqual({ base: 480, sm: 560 })
    expect(CHART_HEIGHT_REF.bumpStatutsLR).toEqual({ base: 480, sm: 600 })
    expect(CHART_HEIGHT_REF.treeTaxo).toEqual({ base: 480, sm: 560 })
    expect(CHART_HEIGHT_REF.funnelFraicheur).toEqual({ base: 360, sm: 400 })
  })
})

describe('fichePromotedHeight — patron override ?? territoire ?? filet', () => {
  it('retourne {base>0, sm>0} pour toute clé promue', () => {
    for (const key of FICHE_PROMOTED_KEYS) {
      const h = fichePromotedHeight(key)
      expect(h.base, `${key}.base`).toBeGreaterThan(0)
      expect(h.sm, `${key}.sm`).toBeGreaterThan(0)
    }
  })

  it('égale la référence territoire pour toute clé ∈ domain(REF) sans override', () => {
    for (const key of PROMOTED_IN_REF) {
      expect(fichePromotedHeight(key)).toEqual(CHART_HEIGHT_REF[key])
    }
  })

  it('applique l\'override fiche pour calendarObs (≠ REF territoire : surplus barre de nav)', () => {
    for (const key of PROMOTED_OVERRIDE) {
      // l'override prime sur la REF (patron override ?? territoire ?? filet)…
      expect(fichePromotedHeight(key)).toEqual(FICHE_HEIGHT_OVERRIDE[key])
      // …et diffère bien de la valeur territoire (sinon ce serait du bruit re-cachant la dérive).
      expect(fichePromotedHeight(key)).not.toEqual(CHART_HEIGHT_REF[key])
    }
    expect(fichePromotedHeight('calendarObs')).toEqual({ base: 720, sm: 760 })
  })

  it('retombe sur le filet {360,360} pour les clés promues hors REF', () => {
    for (const key of PROMOTED_FILET) {
      expect(CHART_HEIGHT_REF[key]).toBeUndefined()
      expect(fichePromotedHeight(key)).toEqual(FICHE_HEIGHT_FALLBACK)
      expect(fichePromotedHeight(key)).toEqual({ base: 360, sm: 360 })
    }
  })

  it('clé totalement inconnue → filet {360,360} (jamais 0 ni absente)', () => {
    expect(fichePromotedHeight('cleInexistante')).toEqual({ base: 360, sm: 360 })
  })

  it('zéro override hauteur orphelin : toute entrée est une clé promue réelle ET ≠ valeur territoire', () => {
    for (const [key, val] of Object.entries(FICHE_HEIGHT_OVERRIDE)) {
      expect(FICHE_PROMOTED_KEYS, `override ${key} doit cibler une clé promue`).toContain(key)
      // un override qui répète la source = bruit qui re-cache la dérive → interdit.
      if (CHART_HEIGHT_REF[key]) {
        expect(val, `override ${key} doit différer de la valeur territoire`).not.toEqual(
          CHART_HEIGHT_REF[key],
        )
      }
    }
  })
})

describe('AC7 — diff de domaines REF ↔ registre fiche promu (anti-renommage silencieux)', () => {
  it('la partition des clés promues (REF vs override vs filet) est figée', () => {
    // toute clé promue est soit REF-pure, soit REF-overridée, soit au filet — jamais ailleurs.
    expect(new Set(FICHE_PROMOTED_KEYS)).toEqual(
      new Set([...PROMOTED_IN_REF, ...PROMOTED_OVERRIDE, ...PROMOTED_FILET]),
    )
  })

  it('chaque clé attendue-en-REF (pure OU overridée) EST présente dans CHART_HEIGHT_REF', () => {
    for (const key of [...PROMOTED_IN_REF, ...PROMOTED_OVERRIDE]) {
      expect(Object.keys(CHART_HEIGHT_REF), `${key} doit exister dans REF`).toContain(key)
    }
  })

  it('chaque clé attendue-au-filet est ABSENTE de CHART_HEIGHT_REF', () => {
    for (const key of PROMOTED_FILET) {
      expect(Object.keys(CHART_HEIGHT_REF), `${key} ne doit PAS être dans REF`).not.toContain(key)
    }
  })
})
