// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Les fiches lisent leur ordre dans `layout_config` (story `backlog-sommaire-10-bascule-lecteurs-fiches`).
 *
 * - AC2 : l'ordre est un argument requis, juste après `visuConfig` ; un `rang` à sa place ne compile pas.
 * - AC3, hors instantané : les deux écarts volontaires, nommés.
 * - AC4 : avec une ligne `layout_config`, l'ordre aplati des sections et de la racine.
 * - AC7 : `ficheAdminEditorOrder(ordreStocke)` rend la même sortie qu'avant à ses trois appelants.
 *
 * Le statu quo sans ligne est tenu par l'instantané `layoutEquivalenceFiches.test.ts`.
 */
import { describe, it, expect } from 'vitest'
import {
  ficheAdminEditorOrder,
  ficheAnalyticalKeys,
  ficheGetAdminOrder,
  ficheRenderableVisus,
  ficheUnifiedSlots,
  seedFicheVisibilityAdmin,
} from '../ficheVisibility'
import { getAdminOrder } from '../toggleableVisu'
import type { AdminVisuConfigHistorique } from '@/test/ordreHistorique'
import { visuConfigToFicheItems } from '../adminVisuEditor'
import { aplatirMonde, catalogueDuMonde, resolveLayoutConfig } from '@/lib/layoutConfig'
import { ordreHistoriqueFiche } from '@/test/ordreHistoriqueFiche'
import { VISU_CONFIG_BAS_BIODIVHDF_2026_10_18 } from '@/test/visuConfigBasBiodivhdf'

/** Le catalogue `espece` relevé sur le code d'AVANT la bascule (`ficheAdminEditorOrder(EMPTY_VISU_CONFIG)`). */
const CATALOGUE_AVANT = [
  'fiche.capsule', 'fiche.kpi', 'phenologie', 'radialBarPheno', 'observationsAnnuelles', 'effortRichesse',
  'decouvertesAnnuelles', 'richesseAnnuelle', 'fiche.accumulationObs', 'funnelFraicheur', 'topEspeces',
  'bumpFamilles', 'areaBumpFamilles', 'evolutionGroupes', 'scatterRichesse', 'radarComparaison', 'calendarObs',
  'fiche.map', 'fiche.statutsDetail', 'groupes', 'pieGroupes', 'heatmapGroupe', 'swarmplotEspeces', 'sunburstTaxo',
  'treemapTaxo', 'fiche.repartitionLr', 'listesRouges', 'statutsReglementaires', 'waffleStatuts',
  'sankeyGroupesStatuts', 'chordStatuts', 'bumpStatutsLR', 'fiche.positionTaxo', 'fiche.apropos',
  'fiche.repartitionMonde', 'fiche.galeriePhotos', 'fiche.especes',
]

// ─── AC2 ─────────────────────────────────────────────────────────────────────

describe('AC2, l’ordre est requis, juste après visuConfig', () => {
  it('un appel sans ordre, ou avec `rang` à sa place, ne compile pas', () => {
    // Jamais exécuté : seule la compilation compte (`npm run typecheck:tests`). Si `ordre` redevenait
    // optionnel ou prenait un défaut, ces directives deviendraient inutiles (TS2578).
    const appels = () => {
      // @ts-expect-error `rang` à la place de l'ordre : `null` n'est pas `readonly string[]`
      ficheGetAdminOrder('taxon', {}, null)
      // @ts-expect-error `rang` à la place de l'ordre : une chaîne n'est pas `readonly string[]`
      ficheRenderableVisus('taxon', {}, 'famille')
      // @ts-expect-error l'ordre manque
      ficheUnifiedSlots('espece', {})
      // @ts-expect-error l'ordre manque
      seedFicheVisibilityAdmin('espece', {})
      // @ts-expect-error l'éditeur exige la liste stockée, `[]` si aucune
      ficheAdminEditorOrder()
    }
    expect(typeof appels).toBe('function')
  })

  it('les fonctions ne lisent plus `visuConfig.order` : un `order` porté par la config est sans effet', () => {
    const avecOrder: AdminVisuConfigHistorique = { order: { fiche: ['fiche.apropos', 'listesRouges', 'fiche.kpi'] } }
    for (const context of ['espece', 'taxon'] as const) {
      expect(ficheGetAdminOrder(context, avecOrder, [])).toEqual(ficheGetAdminOrder(context, {}, []))
      expect(ficheAnalyticalKeys(context, avecOrder, [])).toEqual(ficheAnalyticalKeys(context, {}, []))
    }
  })

  it('getAdminOrder (AC6) rend l’ordre statique du registre, `order` ignoré', () => {
    const avecOrder: AdminVisuConfigHistorique = { order: { fiche: ['fiche.apropos', 'fiche.kpi'], territoire: ['carte'] } }
    expect(getAdminOrder('fiche', avecOrder)).toEqual(getAdminOrder('fiche', {}))
    expect(getAdminOrder('territoire', avecOrder)).toEqual(getAdminOrder('territoire', {}))
  })
})

// ─── AC3, les écarts volontaires ─────────────────────────────────────────────

describe('AC3, écarts volontaires (hors instantané)', () => {
  const sorties = (cfg: unknown) => {
    const ordre = ordreHistoriqueFiche(cfg)
    return (['espece', 'taxon'] as const).map((c) => [ficheGetAdminOrder(c, {}, ordre), ficheUnifiedSlots(c, {}, ordre)])
  }

  it('écart n° 1 : un `order.fiche` qui n’est pas un tableau faisait lever ; il se lit comme « aucun ordre »', () => {
    // Avant la bascule, `custom.map is not a function` (relevé au Debug Log de la story, 2026-10-18).
    for (const fiche of ['fiche.map', { a: 1 }, 42]) expect(sorties({ order: { fiche } })).toEqual(sorties({}))
  })

  it('écart n° 1 bis : un tableau qui porte une non-chaîne est écarté en entier (règle de la dérivation, story 4)', () => {
    // Avant : `[1, 'fiche.map']` plaçait `fiche.map` en tête. La dérivation n'accepte qu'un tableau de chaînes.
    expect(sorties({ order: { fiche: [1, 'fiche.map'] } })).toEqual(sorties({}))
  })

  it('écart n° 2 : une native listée deux fois n’est plus rendue deux fois ; la dernière position gagne toujours', () => {
    // Avant : `getAdminOrder` filtrait la liste stockée sans dédoublonner, donc `fiche.map` sortait
    // DEUX fois du catalogue (seed, chipset, recomposition). Décision du 2026-10-18.
    const enDouble = { order: { fiche: ['fiche.map', 'phenologie', 'fiche.kpi', 'fiche.map', 'fiche.apropos', 'phenologie', 'listesRouges'] } }
    const dedoublonne = { order: { fiche: ['fiche.kpi', 'fiche.map', 'fiche.apropos', 'phenologie', 'listesRouges'] } }
    for (const context of ['espece', 'taxon'] as const) {
      const rendu = ficheRenderableVisus(context, {}, ordreHistoriqueFiche(enDouble))
      expect(new Set(rendu).size).toBe(rendu.length)
      expect(rendu).toEqual(ficheRenderableVisus(context, {}, ordreHistoriqueFiche(dedoublonne)))
      expect(ficheGetAdminOrder(context, {}, ordreHistoriqueFiche(enDouble))).toEqual(
        ficheGetAdminOrder(context, {}, ordreHistoriqueFiche(dedoublonne))
      )
    }
  })
})

// ─── AC4, avec une ligne layout_config ───────────────────────────────────────

describe('AC4, avec une ligne layout_config : l’ordre aplati, sans titre ni disponibilité', () => {
  const stored = {
    version: 1,
    mondes: {
      espece: {
        blocs: [
          {
            type: 'section',
            id: 'sec-ecologie1',
            titre: 'Écologie',
            blocs: [{ type: 'stat', cle: 'fiche.apropos' }, { type: 'stat', cle: 'phenologie' }],
          },
          { type: 'stat', cle: 'fiche.kpi' },
          {
            type: 'section',
            id: 'sec-statuts01',
            titre: 'Statuts',
            // Une disponibilité déclarée n'est PAS appliquée ici (étape 2 de la story 11a).
            disponibilite: 'espece',
            blocs: [{ type: 'stat', cle: 'listesRouges' }, { type: 'stat', cle: 'fiche.especes' }, { type: 'stat', cle: 'fiche.map' }],
          },
        ],
      },
    },
  }
  const monde = resolveLayoutConfig('espece', stored, { stats_config: [], visu_config: {} })
  const ordre = aplatirMonde(monde)

  it('le monde est réglé, et les visus absentes du layout tombent en fin de racine (règle 6)', () => {
    expect(monde.origine).toBe('reglee')
    expect(ordre.slice(0, 6)).toEqual(['fiche.apropos', 'phenologie', 'fiche.kpi', 'listesRouges', 'fiche.especes', 'fiche.map'])
    expect(monde.ajoutees).toContain('calendarObs')
    expect(ordre.indexOf('calendarObs')).toBeGreaterThan(ordre.indexOf('fiche.map'))
  })

  it('ficheGetAdminOrder suit l’ordre aplati, sections traversées sans titre', () => {
    const taxon = ficheGetAdminOrder('taxon', {}, ordre)
    expect(taxon.slice(0, 6)).toEqual(['fiche.apropos', 'phenologie', 'fiche.kpi', 'listesRouges', 'fiche.especes', 'fiche.map'])
    // Ordre PLAT : une section restreinte à l'espèce n'est pas filtrée sur le taxon en story 10.
    expect(taxon).toContain('listesRouges')
    const espece = ficheGetAdminOrder('espece', {}, ordre)
    expect(espece.slice(0, 4)).toEqual(['fiche.apropos', 'phenologie', 'fiche.kpi', 'fiche.map'])
  })

  it('ficheUnifiedSlots : l’éditorial placé avant la première stat passe au-dessus de la grille, la table à sa place', () => {
    const slots = ficheUnifiedSlots('taxon', {}, ordre)
    expect(slots.slice(0, 3)).toEqual([{ kind: 'editorial', key: 'fiche.apropos' }, { kind: 'analytics' }, { kind: 'especes' }])
    expect(slots.filter((s) => s.kind === 'analytics')).toHaveLength(1)
  })

  it('une visu admin-pilotable absente du layout reste rendue, en fin de racine', () => {
    const sansCalendrier = {
      version: 1,
      mondes: { espece: { blocs: catalogueDuMonde('espece').filter((k) => k !== 'calendarObs').map((cle) => ({ type: 'stat', cle })) } },
    }
    const o = aplatirMonde(resolveLayoutConfig('espece', sansCalendrier, { stats_config: [], visu_config: {} }))
    expect(o.at(-1)).toBe('calendarObs')
    const rendu = ficheRenderableVisus('espece', {}, o)
    expect(rendu.at(-1)).toBe('calendarObs')
  })
})

// ─── AC7, l'éditeur admin ────────────────────────────────────────────────────

describe('AC7, ficheAdminEditorOrder(ordreStocke) : même sortie à ses trois appelants', () => {
  it('catalogueDuMonde(espece) = ficheAdminEditorOrder([]) = le catalogue d’avant', () => {
    expect(ficheAdminEditorOrder([])).toEqual(CATALOGUE_AVANT)
    expect(catalogueDuMonde('espece')).toEqual(CATALOGUE_AVANT)
  })

  it('la dérivation espèce rend l’ordre stocké complet de bas-biodivhdf tel quel', () => {
    const fiche = VISU_CONFIG_BAS_BIODIVHDF_2026_10_18.order!.fiche!
    expect(ordreHistoriqueFiche(VISU_CONFIG_BAS_BIODIVHDF_2026_10_18)).toEqual(fiche)
    expect(ficheAdminEditorOrder(fiche)).toEqual(fiche)
  })

  // Story backlog-sommaire-14a (AC7) : l'éditeur ne lit plus `order.fiche`. Ses items suivent le
  // catalogue ; l'écran les range dans l'ordre du monde résolu de `layout_config`.
  it('l’éditeur liste ses items dans l’ordre du catalogue, `order.fiche` ou non', () => {
    expect(visuConfigToFicheItems(VISU_CONFIG_BAS_BIODIVHDF_2026_10_18).map((i) => i.key)).toEqual(CATALOGUE_AVANT)
    expect(visuConfigToFicheItems({}).map((i) => i.key)).toEqual(CATALOGUE_AVANT)
  })
})
