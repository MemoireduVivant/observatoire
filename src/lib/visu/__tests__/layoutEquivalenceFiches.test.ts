// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Équivalence des fiches SANS ligne `layout_config` (story `backlog-sommaire-10-bascule-lecteurs-fiches`,
 * AC3) : l'ordre que les fiches tiraient de `visu_config.order.fiche` et celui qu'elles tirent de la
 * dérivation historique du monde `espece` sont le même, sortie par sortie.
 *
 * L'instantané a été écrit et committé sur le code d'AVANT la bascule (lecture directe de
 * `order.fiche`) ; la bascule ne change que l'adaptateur `sorties`, jamais le fichier `.snap`. Une
 * ligne de `.snap` qui bouge est une fiche, un lien partagé ou un sommaire qui change sans que l'admin
 * ait rien rangé (`git diff --exit-code` sur le `.snap`, Définition de fini).
 *
 * Il ne fait pas doublon avec l'équivalence de la story 8 (`ficheRenderableVisus` seul) : lui seul
 * tient `ficheGetAdminOrder` (éditoriaux, `fiche.especes`, natives pilotables par l'admin seulement),
 * `ficheUnifiedSlots` (position de la grille), le seed, la recomposition taxon et le sommaire.
 */
import { describe, it, expect } from 'vitest'
import {
  ficheAnalyticalKeys,
  ficheComposeStatsOrder,
  ficheEditorialKeys,
  ficheGetAdminOrder,
  ficheOrderVisibleStats,
  ficheRenderableDefaultOrder,
  ficheRenderableVisus,
  ficheUnifiedSlots,
  seedFicheVisibilityAdmin,
  type FicheGateCube,
} from '../ficheVisibility'
import type { AdminVisuConfigHistorique } from '@/test/ordreHistorique'
import type { TaxonRangSupra } from '@/lib/taxonRang'
import type { FicheContext } from '@/lib/fiches/types'
import { VISU_CONFIG_BAS_BIODIVHDF_2026_10_18 } from '@/test/visuConfigBasBiodivhdf'
import { ordreHistoriqueFiche } from '@/test/ordreHistoriqueFiche'

// ─── Le corpus ───────────────────────────────────────────────────────────────

const ORDRE_BAS = VISU_CONFIG_BAS_BIODIVHDF_2026_10_18.order!.fiche!

const CORPUS: Record<string, AdminVisuConfigHistorique> = {
  'visu_config vide': {},
  'order.fiche complet (ordre de bas-biodivhdf inversé)': { order: { fiche: [...ORDRE_BAS].reverse() } },
  'order.fiche partiel : les 9 natives seules, promues non listées': {
    order: {
      fiche: [
        'fiche.especes', 'fiche.galeriePhotos', 'fiche.repartitionMonde', 'fiche.apropos', 'fiche.positionTaxo',
        'fiche.accumulationObs', 'fiche.statutsDetail', 'fiche.map', 'fiche.kpi',
      ],
    },
  },
  'order.fiche avec clés inconnues': {
    order: { fiche: ['fiche.statutLr', 'cleInconnue', 'treemapTaxo', 'fiche.map', '__proto__', 'phenologie', 'fiche.kpi'] },
  },
  // Le cas « clé en double » n'est plus ici : l'ancien code rendait une native listée deux fois
  // DEUX fois (écart volontaire n° 2, `ficheOrdreLayout.test.ts`, décision du 2026-10-18).
  'order.fiche avec hidden': {
    order: { fiche: ['fiche.apropos', 'phenologie', 'fiche.map', 'fiche.kpi', 'calendarObs', 'listesRouges'] },
    hidden: { 'fiche.map': true, phenologie: true, 'fiche.apropos': true, sunburstTaxo: true },
  },
  'order.fiche avec disponibilite': {
    order: { fiche: ['calendarObs', 'phenologie', 'fiche.kpi', 'radialBarPheno', 'observationsAnnuelles'] },
    disponibilite: { phenologie: 'taxon', calendarObs: 'espece', observationsAnnuelles: 'taxon', radialBarPheno: 'espece' },
  },
  'un bloc éditorial placé avant la première stat': {
    order: { fiche: ['fiche.apropos', 'fiche.positionTaxo', 'fiche.kpi', 'phenologie', 'fiche.galeriePhotos', 'fiche.map'] },
  },
  'fiche.especes placé en tête': { order: { fiche: ['fiche.especes', 'fiche.capsule', 'fiche.kpi', 'fiche.map'] } },
  'ex aequo à 32, 35, 38 et 999 non listés': {
    order: { fiche: ['bumpStatutsLR', 'fiche.kpi'] },
  },
  'order.fiche avec seuils de rang et défauts visibles': {
    order: { fiche: ['groupes', 'sunburstTaxo', 'fiche.kpi', 'phenologie', 'topEspeces'] },
    min_rang: { groupes: 'classe', sunburstTaxo: 'ordre', 'fiche.kpi': 'phylum' },
    min_rang_sens: { sunburstTaxo: 'bas' },
    visible_by_default: { groupes: 'both', phenologie: 'none', topEspeces: true, 'fiche.map': false },
  },
  'order.fiche vide ([])': { order: { fiche: [] } },
  'visu_config réelle de bas-biodivhdf (2026-10-18)': VISU_CONFIG_BAS_BIODIVHDF_2026_10_18,
}

const CONTEXTES: { nom: string; context: FicheContext; rang: TaxonRangSupra | null }[] = [
  { nom: 'espece', context: 'espece', rang: null },
  { nom: 'taxon sans rang', context: 'taxon', rang: null },
  { nom: 'taxon regne', context: 'taxon', rang: 'regne' },
  { nom: 'taxon ordre', context: 'taxon', rang: 'ordre' },
  { nom: 'taxon famille', context: 'taxon', rang: 'famille' },
]

// Un cube plein : 40 espèces à statut, 4 groupes, 24 familles, 12 ordres, 6 classes (le gate
// hiérarchique veut 5 enfants au premier nœud branchant).
const GROUPES = ['Oiseaux', 'Mammifères', 'Reptiles', 'Amphibiens']
const LR = ['CR', 'EN', 'VU', 'NT', 'LC']
const especes = Array.from({ length: 40 }, (_, i) => ({ i, cd_ref: String(1000 + i) }))
function cubePlein(rang: TaxonRangSupra | null): FicheGateCube {
  return {
    statutsEspeces: especes.map(({ i, cd_ref }) => ({
      cd_ref,
      cd_ref_sp: cd_ref,
      group2_inpn: GROUPES[i % 4],
      lrCode: LR[i % 5],
      protege: i % 3 === 0,
      znieff: i % 4 === 0,
      annees: [{ an_obs: 2020, nb_obs: 1 + i }],
    })),
    structureEspeces: especes.map(({ i, cd_ref }) => ({
      cd_ref,
      cd_ref_sp: cd_ref,
      nom_valide: `Espèce ${i}`,
      nom_vern: null,
      group2_inpn: GROUPES[i % 4],
      famille: `Famille${i % 24}`,
      ordre: `Ordre${Math.floor((i % 24) / 2)}`,
      classe: `Classe${Math.floor((i % 24) / 4)}`,
      phylum: 'Chordata',
      regne: 'Animalia',
      annees: [{ an_obs: 2015 + (i % 6), nb_obs: 1 + i }],
    })),
    structureSaison: GROUPES.flatMap((g) => [3, 6, 9].map((mois_obs) => ({ mois_obs, group2_inpn: g, nb_obs: 5 }))),
    ...(rang ? { rang } : {}),
  }
}
const cubeVide = (rang: TaxonRangSupra | null): FicheGateCube => ({
  statutsEspeces: [],
  structureEspeces: [],
  structureSaison: [],
  ...(rang ? { rang } : {}),
})

/** Un `statsOrder` arbitraire, avec doublon et clé hors catalogue, pour `ficheOrderVisibleStats`. */
const VISIBLES = ['fiche.map', 'listesRouges', 'phenologie', 'fiche.map', 'cleHorsCatalogue', 'fiche.kpi', 'groupes', 'calendarObs', 'fiche.apropos']

// ─── L'adaptateur, seul lieu que la bascule réécrit ──────────────────────────

function sorties(cfg: AdminVisuConfigHistorique, context: FicheContext, rang: TaxonRangSupra | null) {
  // Après la bascule (story `backlog-sommaire-10`) : l'ordre vient du monde `espece` dérivé, par le
  // vrai chemin de la page (`resolveLayoutConfig` puis `aplatirMonde`), jamais de `cfg.order`.
  const ordre = ordreHistoriqueFiche(cfg)
  return {
    ficheRenderableVisus: ficheRenderableVisus(context, cfg, ordre, rang),
    ficheAnalyticalKeys: ficheAnalyticalKeys(context, cfg, ordre, rang, false),
    ficheAnalyticalKeys_kpiEpingle: ficheAnalyticalKeys(context, cfg, ordre, rang, true),
    ficheEditorialKeys: ficheEditorialKeys(cfg, ordre, rang),
    ficheUnifiedSlots: ficheUnifiedSlots(context, cfg, ordre, rang, false),
    ficheUnifiedSlots_kpiEpingle: ficheUnifiedSlots(context, cfg, ordre, rang, true),
    seedFicheVisibilityAdmin: seedFicheVisibilityAdmin(context, cfg, ordre, rang, false),
    seedFicheVisibilityAdmin_kpiEpingle: seedFicheVisibilityAdmin(context, cfg, ordre, rang, true),
    ficheOrderVisibleStats: ficheOrderVisibleStats(context, cfg, ordre, VISIBLES, rang),
    ficheGetAdminOrder: ficheGetAdminOrder(context, cfg, ordre, rang),
    ficheRenderableDefaultOrder: ficheRenderableDefaultOrder(context, cfg, ordre, rang),
    ficheComposeStatsOrder_cubeVide: ficheComposeStatsOrder(context, cfg, ordre, cubeVide(rang), false),
    ficheComposeStatsOrder_cubePlein: ficheComposeStatsOrder(context, cfg, ordre, cubePlein(rang), false),
    ficheComposeStatsOrder_cubePlein_kpiEpingle: ficheComposeStatsOrder(context, cfg, ordre, cubePlein(rang), true),
  }
}

// ─── L'instantané ────────────────────────────────────────────────────────────

// Story `backlog-sommaire-11b` (C3) : l'instantané est régénéré parce que le store ne replie plus.
// Seules changent les sorties d'ordre (`seedFicheVisibilityAdmin*`, `ficheOrderVisibleStats`,
// `ficheComposeStatsOrder_*`), et par permutation seulement (mêmes clés, ordre admin non replié) :
// vérifié champ par champ contre l'instantané d'avant, aucune autre sortie n'a bougé.

describe('équivalence des fiches sans ligne layout_config (AC3)', () => {
  for (const [nom, cfg] of Object.entries(CORPUS)) {
    describe(nom, () => {
      it.each(CONTEXTES.map((c) => [c.nom, c] as const))('%s', (_, c) => {
        expect(sorties(cfg, c.context, c.rang)).toMatchSnapshot()
      })
    })
  }

  it('le cube plein ouvre bien les gates de données (sinon l’instantané ne couvrirait que l’absence)', () => {
    const taxon = ficheComposeStatsOrder('taxon', {}, ordreHistoriqueFiche({}), cubePlein('regne'))
    for (const k of ['listesRouges', 'waffleStatuts', 'heatmapGroupe', 'sunburstTaxo']) expect(taxon).toContain(k)
  })
})
