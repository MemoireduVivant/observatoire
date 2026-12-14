// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story 16-7 — promotion catalogue + curation `defaultVisible` + gates + `getColSpan` fiche.
 *
 * Tests des résolveurs PURS (hors React) : catalogue résolu par contexte
 * (`availableContextsForKey ∩ resolveDisponibilite ∩ contexte`), curation
 * `FICHE_DEFAULT_VISIBLE`, application des gates à la composition de `statsOrder`
 * (hiérarchie / masse-statuts), parité `getColSpan` sur l'ensemble RENDU, libellé sobre.
 */
import { describe, it, expect } from 'vitest'
import {
  ficheRenderableVisus,
  ficheRenderableDefaultOrder,
  ficheComposeStatsOrder,
  ficheGetColSpan,
  isFicheCubeDependent,
  seedFicheVisibilityAdmin,
} from '../ficheVisibility'
import { FICHE_DEFAULT_VISIBLE, FICHE_PROMOTED_KEYS } from '@/lib/fiches/registry'
import { STATS_REGISTRY } from '@/lib/statsRegistry'
import type {
  TaxonStatutCubeEspece,
  TaxonStructureEspece,
  TaxonSaisonGroupePoint,
} from '@/types/fiche-taxon'
import { ordreHistoriqueFiche } from '@/test/ordreHistoriqueFiche'

/* ------------------------------------------------------------------ */
/* Fixtures cube                                                       */
/* ------------------------------------------------------------------ */

const statutEspece = (i: number, over: Partial<TaxonStatutCubeEspece> = {}): TaxonStatutCubeEspece => ({
  cd_ref: String(1000 + i),
  group2_inpn: 'Oiseaux',
  lrCode: null,
  protege: false,
  znieff: false,
  annees: [{ an_obs: 2020, nb_obs: 3 }],
  ...over,
})

/** N espèces protégées (= à statut) → passesStatusMassGate vrai si N ≥ 5. */
const statutsCube = (nbAStatut: number, nbTotal = nbAStatut): TaxonStatutCubeEspece[] =>
  Array.from({ length: nbTotal }, (_, i) =>
    statutEspece(i, i < nbAStatut ? { protege: true } : {}),
  )

const structEspece = (i: number, over: Partial<TaxonStructureEspece> = {}): TaxonStructureEspece => ({
  cd_ref: String(2000 + i),
  nom_valide: `Espèce ${i}`,
  nom_vern: null,
  group2_inpn: 'Oiseaux',
  famille: `Famille${i % 6}`,
  ordre: `Ordre${i % 3}`,
  classe: 'Aves',
  phylum: 'Chordata',
  regne: 'Animalia',
  annees: [{ an_obs: 2020, nb_obs: 5 }],
  ...over,
})

/** Arbre profond (≥5 ordres distincts, plusieurs niveaux) → passesHierarchyGate vrai si rang supra. */
const structureDeep = (): TaxonStructureEspece[] =>
  Array.from({ length: 30 }, (_, i) =>
    structEspece(i, { ordre: `Ordre${i % 6}`, famille: `Famille${i % 12}` }),
  )

const saison: TaxonSaisonGroupePoint[] = [
  { mois_obs: 5, group2_inpn: 'Oiseaux', nb_obs: 12 },
]

const emptyCube = {
  statutsEspeces: [] as TaxonStatutCubeEspece[],
  structureEspeces: [] as TaxonStructureEspece[],
  structureSaison: [] as TaxonSaisonGroupePoint[],
  rang: 'classe',
}

/* ------------------------------------------------------------------ */
/* Catalogue résolu                                                    */
/* ------------------------------------------------------------------ */

describe('ficheRenderableVisus — catalogue résolu par contexte (AC1)', () => {
  it('espèce : exclut les stats taxon-only (waffleStatuts, sunburstTaxo…)', () => {
    const cat = ficheRenderableVisus('espece', {}, [])
    expect(cat).toContain('phenologie') // espece+taxon
    expect(cat).toContain('calendarObs')
    expect(cat).not.toContain('waffleStatuts') // taxon-only
    expect(cat).not.toContain('sunburstTaxo')
    expect(cat).not.toContain('listesRouges')
  })

  it('taxon : inclut les promues taxon rendables', () => {
    const cat = ficheRenderableVisus('taxon', {}, [])
    for (const k of ['phenologie', 'listesRouges', 'waffleStatuts', 'heatmapGroupe', 'sunburstTaxo', 'treemapTaxo']) {
      expect(cat).toContain(k)
    }
  })

  it('une stat masquée admin (disponibilite restreinte espèce) disparaît du catalogue taxon', () => {
    // phenologie capability=['espece','taxon'] ; on restreint sa disponibilité à 'espece'
    // → hors taxon (le clamp 16-4 la garde dans la capability mais l'enlève du taxon).
    const cat = ficheRenderableVisus('taxon', { disponibilite: { phenologie: 'espece' } }, ordreHistoriqueFiche({ disponibilite: { phenologie: 'espece' } }))
    expect(cat).not.toContain('phenologie')
    // une stat espece+taxon non restreinte reste présente
    expect(cat).toContain('calendarObs')
  })

  it('une stat masquée admin (hidden) disparaît du catalogue', () => {
    const cat = ficheRenderableVisus('taxon', { hidden: { listesRouges: true } }, ordreHistoriqueFiche({ hidden: { listesRouges: true } }))
    expect(cat).not.toContain('listesRouges')
  })

  it('catalogue ordonné A.8 : KPI avant phéno avant statuts', () => {
    const cat = ficheRenderableVisus('taxon', {}, [])
    expect(cat.indexOf('fiche.kpi')).toBeLessThan(cat.indexOf('phenologie'))
    expect(cat.indexOf('phenologie')).toBeLessThan(cat.indexOf('listesRouges'))
  })
})

/* ------------------------------------------------------------------ */
/* Curation defaultVisible                                             */
/* ------------------------------------------------------------------ */

describe('FICHE_DEFAULT_VISIBLE — curation par contexte (AC3, bascule 16-11, wahoo 18-3)', () => {
  // Story 16-11 : bascule effectuée — phenologie est au défaut, fiche.pheno supprimé.
  // Story 18-3 (wahoo) : seed taxon enrichi à 14 clés (espèce reste sobre, 5 clés).
  it('défaut promu (espèce 5 / taxon 14) — phenologie présent, fiche.pheno absent', () => {
    // Espèce reste BORNÉE (sobriété mono-espèce préservée, 18-3 AC3).
    expect(FICHE_DEFAULT_VISIBLE.espece.size).toBeGreaterThanOrEqual(4)
    expect(FICHE_DEFAULT_VISIBLE.espece.size).toBeLessThanOrEqual(8)
    // Taxon : la borne « anti-surcharge ≤ 8 » est LEVÉE (décision PO wahoo 2026-06-19, rôle
    // vitrine). On garde une borne basse de sanité ; le lock EXACT 14 clés vit plus bas.
    expect(FICHE_DEFAULT_VISIBLE.taxon.size).toBeGreaterThanOrEqual(14)
    expect(FICHE_DEFAULT_VISIBLE.espece.has('phenologie')).toBe(true)
    expect(FICHE_DEFAULT_VISIBLE.taxon.has('phenologie')).toBe(true)
    expect(FICHE_DEFAULT_VISIBLE.espece.has('fiche.pheno')).toBe(false)
    expect(FICHE_DEFAULT_VISIBLE.taxon.has('fiche.pheno')).toBe(false)
    // Composition : JAMAIS au défaut espèce (mono-espèce → disque/pavé mono-couleur dégénéré).
    // Story 18-3 (wahoo) : `sunburstTaxo` ET `treemapTaxo` sont DÉLIBÉRÉMENT seedés au défaut
    // taxon (paire forme-contrastée anneaux↔pavé = démonstration de richesse). L'invariant qui
    // TIENT est désormais l'absence côté ESPÈCE (ligne de défense déplacée, pas supprimée).
    for (const spectacu of ['sunburstTaxo', 'treemapTaxo']) {
      expect(FICHE_DEFAULT_VISIBLE.espece.has(spectacu)).toBe(false)
      expect(FICHE_DEFAULT_VISIBLE.taxon.has(spectacu)).toBe(true)
    }
  })

  it('espèce = ZÉRO stat de diversité/composition/statut agrégé (sobriété mono-espèce, 18-3 AC3)', () => {
    // Invariant abrogé « aucune forme excessive au défaut taxon » (décision PO wahoo) → remplacé
    // par l'invariant qui tient : les 8 promues arbitrées 18-3 (toutes seedées TAXON) sont
    // TOUTES absentes du seed ESPÈCE (sans objet sur une espèce unique). C'est là qu'est la
    // ligne de défense de la sobriété, pas dans un plafond taxon.
    const PROMUES_18_3 = [
      'radialBarPheno', 'observationsAnnuelles', 'richesseAnnuelle', 'sunburstTaxo',
      'treemapTaxo', 'statutsReglementaires', 'sankeyGroupesStatuts', 'bumpStatutsLR',
    ]
    expect(PROMUES_18_3.filter((k) => FICHE_DEFAULT_VISIBLE.espece.has(k))).toEqual([])
    // … et toutes BIEN seedées taxon (le seed wahoo est complet).
    expect(PROMUES_18_3.filter((k) => !FICHE_DEFAULT_VISIBLE.taxon.has(k))).toEqual([])
  })

  it('anti-double-phéno (AC11) : JAMAIS phenologie ET fiche.pheno simultanément au défaut', () => {
    for (const ctx of ['espece', 'taxon'] as const) {
      const both = FICHE_DEFAULT_VISIBLE[ctx].has('phenologie') && FICHE_DEFAULT_VISIBLE[ctx].has('fiche.pheno')
      expect(both).toBe(false)
      // en 16-11 : c'est phenologie qui est au défaut, fiche.pheno supprimé du registre.
      expect(FICHE_DEFAULT_VISIBLE[ctx].has('phenologie')).toBe(true)
      expect(FICHE_DEFAULT_VISIBLE[ctx].has('fiche.pheno')).toBe(false)
    }
  })

  it('override admin visible_by_default respecté (promotion d\'une stat offerte)', () => {
    // observationsAnnuelles n'est PAS au défaut espèce → on la force visible par admin.
    const order = ficheRenderableDefaultOrder('espece', { visible_by_default: { observationsAnnuelles: true } }, ordreHistoriqueFiche({ visible_by_default: { observationsAnnuelles: true } }))
    expect(order).toContain('observationsAnnuelles')
  })

  // Story 18-3 (wahoo) — verrou paramétrique de la table de décision. RENVERSEMENT de la table
  // « Épuré » v0.2 (2-OUI/6-NON) : décision PO 2026-06-19 → les 8 promues arbitrées sont TOUTES
  // seedées taxon (aucune paire « même donnée + même forme » dans le lot). Invariant maintenu par
  // cas : jamais sur espèce (AC3, sobriété mono-espèce).
  const SEED_TAXON_DECISION: [string, boolean][] = [
    ['radialBarPheno', true], ['observationsAnnuelles', true],
    ['richesseAnnuelle', true], ['sunburstTaxo', true],
    ['treemapTaxo', true], ['statutsReglementaires', true],
    ['sankeyGroupesStatuts', true], ['bumpStatutsLR', true],
  ]

  it.each(SEED_TAXON_DECISION)(
    '18-3 décision wahoo : %s seedée taxon=%s, jamais sur espèce (AC1, AC3)',
    (key, seedTaxon) => {
      expect(FICHE_DEFAULT_VISIBLE.taxon.has(key)).toBe(seedTaxon)
      expect(FICHE_DEFAULT_VISIBLE.espece.has(key)).toBe(false)
    },
  )

  it('couverture : SEED_TAXON_DECISION couvre exactement les 8 promues du périmètre', () => {
    const keys = SEED_TAXON_DECISION.map(([k]) => k)
    expect(keys).toHaveLength(8)
    // les 8 sont bien des clés promues rendables (sous-ensemble de FICHE_PROMOTED_KEYS)
    const promoted = new Set(FICHE_PROMOTED_KEYS)
    expect(keys.every((k) => promoted.has(k))).toBe(true)
  })

  // Story 18-3 (Task 3) — LOCK EXACT du seed taxon enrichi (anti-dérive : toute future story qui
  // re-touche le set produit un diff lisible). 14 clés analytiques wahoo + 1 table descendante
  // (story 18-26) = 15 : 2 natives (kpi/map) + 4 temporelles + 3 composition + 5 statuts + fiche.especes.
  // `backlog-statuts-s4` : 16ᵉ clé, `fiche.repartitionLr`. Seedée parce qu'elle REMPLACE un
  // encart qui était toujours affiché (bandeau d'identité) — ne pas la seeder retirerait de la
  // fiche, sans un mot, une information qui y était. Coexiste avec `listesRouges` : même donnée,
  // forme différente, c'est-à-dire le cas que la règle 18-3 dit de GARDER.
  it('lock exact taxon : FICHE_DEFAULT_VISIBLE.taxon = 16 clés explicites (wahoo 18-3 + table 18-26 + S4)', () => {
    expect(FICHE_DEFAULT_VISIBLE.taxon).toEqual(
      new Set([
        'fiche.kpi',
        'phenologie', 'radialBarPheno', 'observationsAnnuelles', 'richesseAnnuelle',
        'fiche.map',
        'heatmapGroupe', 'sunburstTaxo', 'treemapTaxo',
        'fiche.repartitionLr', // story `backlog-statuts-s4` : remplace l'encart du bandeau d'identité
        'listesRouges', 'statutsReglementaires', 'waffleStatuts', 'sankeyGroupesStatuts', 'bumpStatutsLR',
        'fiche.especes', // story 18-26 : table « Espèces de ce taxon » défaut-on (rendue hors grille)
      ]),
    )
    expect(FICHE_DEFAULT_VISIBLE.taxon.size).toBe(16)
  })

  // `backlog-statuts-s3` : `fiche.statutsDetail`. Ne coûte rien aux 72 % de taxons sans statut —
  // le bloc ne se rend pas du tout (AC7).
  //
  // ⛔ 6 clés jusqu'au 2026-08-06 : `fiche.statutLr` (badge consolidé) a été RETIRÉ. Le lock
  // DESCEND à 5 — il ne se relâche pas : un seed espèce qui regrossit sans décision PO reste ce
  // que ce test attrape.
  //
  // ⚠️ La justification d'origine de la paire disait « ce n'est PAS un doublon du badge : même
  // donnée, forme différente », le critère qui fait garder une visu (18-3). Elle est retirée et
  // non conservée : le PO l'a RENVERSÉE à l'écran — ce n'était pas une autre forme, c'était la
  // même en moins précis. La laisser en place à côté du verdict inverse garantissait qu'un futur
  // lecteur applique le mauvais.
  it('lock anti-régression espèce : FICHE_DEFAULT_VISIBLE.espece byte-identique (5 clés)', () => {
    expect(FICHE_DEFAULT_VISIBLE.espece).toEqual(
      new Set([
        'fiche.kpi',
        'phenologie',
        'calendarObs',
        'fiche.map',
        'fiche.statutsDetail',
      ]),
    )
  })

  // Story 18-54 (AC8 / Décision G) — funnelFraicheur OPT-IN fiche (activable depuis le chipset, hors
  // seed de montage) : ∉ FICHE_DEFAULT_VISIBLE.taxon ⇒ déjà acquis, VERROUILLÉ ici. Le `defaultVisible:
  // true` du REGISTRE territoire (temporel.ts) gouverne le TERRITOIRE (le funnel s'y affiche par défaut),
  // PAS la fiche (curée par FICHE_DEFAULT_VISIBLE, fix 18-22) → il reste INCHANGÉ (flipper = régression
  // territoire : le funnel disparaîtrait des dashboards). Les deux niveaux sont orthogonaux.
  it('funnelFraicheur (story 18-54) : opt-in fiche (∉ FICHE_DEFAULT_VISIBLE) mais defaultVisible:true au registre TERRITOIRE', () => {
    expect(FICHE_DEFAULT_VISIBLE.taxon.has('funnelFraicheur')).toBe(false)
    expect(FICHE_DEFAULT_VISIBLE.espece.has('funnelFraicheur')).toBe(false)
    const entry = STATS_REGISTRY.find((s) => s.key === 'funnelFraicheur')
    expect(entry?.defaultVisible).toBe(true) // registre territoire INTACT (gouverne les dashboards)
    expect(entry?.availableContexts).toEqual(['taxon'])
  })

  // Story 18-56 (AC7 / Décision D) — topEspeces OPT-IN fiche (∉ FICHE_DEFAULT_VISIBLE) malgré
  // `defaultVisible:true` au registre TERRITOIRE : anti-doublon avec la table `fiche.especes` (même
  // donnée top-15, déjà seedée on en taxon). Le `defaultVisible:true` territoire gouverne les
  // dashboards (le top s'y affiche par défaut), PAS la fiche (curée par FICHE_DEFAULT_VISIBLE) → il
  // reste INCHANGÉ (flipper = régression territoire). Taxon-only (`availableContexts:['taxon']`).
  it('topEspeces (story 18-56) : opt-in fiche (∉ FICHE_DEFAULT_VISIBLE) mais defaultVisible:true au registre TERRITOIRE', () => {
    expect(FICHE_DEFAULT_VISIBLE.taxon.has('topEspeces')).toBe(false)
    expect(FICHE_DEFAULT_VISIBLE.espece.has('topEspeces')).toBe(false)
    const entry = STATS_REGISTRY.find((s) => s.key === 'topEspeces')
    expect(entry?.defaultVisible).toBe(true) // registre territoire INTACT (gouverne les dashboards)
    expect(entry?.availableContexts).toEqual(['taxon'])
  })

  // Story 18-57 (AC7 / Décision H) — effortRichesse OPT-IN fiche (∉ FICHE_DEFAULT_VISIBLE) malgré
  // `defaultVisible:true` au registre TERRITOIRE : anti-doublon avec observationsAnnuelles +
  // richesseAnnuelle (déjà seedées, portent séparément les 2 mêmes métriques). Le `defaultVisible:true`
  // territoire gouverne les dashboards (PAS la fiche, curée par FICHE_DEFAULT_VISIBLE) → INCHANGÉ.
  it('effortRichesse (story 18-57) : opt-in fiche (∉ FICHE_DEFAULT_VISIBLE) mais defaultVisible:true au registre TERRITOIRE', () => {
    expect(FICHE_DEFAULT_VISIBLE.taxon.has('effortRichesse')).toBe(false)
    expect(FICHE_DEFAULT_VISIBLE.espece.has('effortRichesse')).toBe(false)
    const entry = STATS_REGISTRY.find((s) => s.key === 'effortRichesse')
    expect(entry?.defaultVisible).toBe(true) // registre territoire INTACT (gouverne les dashboards)
    expect(entry?.availableContexts).toEqual(['taxon'])
  })
})

describe('effortRichesse — gate de rang (story 18-57, AC6 ; aucun minRang)', () => {
  it('catalogue : effortRichesse visible à TOUS les rangs supra (aucun minRang, axe année)', () => {
    for (const rang of ['regne', 'phylum', 'classe', 'ordre', 'famille'] as const) {
      expect(ficheRenderableVisus('taxon', {}, [], rang), `rang ${rang}`).toContain('effortRichesse')
    }
  })

  it('contexte ESPÈCE : effortRichesse N/A (availableContexts:[taxon])', () => {
    expect(ficheRenderableVisus('espece', {}, [], undefined as never)).not.toContain('effortRichesse')
  })
})

/* ------------------------------------------------------------------ */
/* Seed de montage (cube différé)                                      */
/* ------------------------------------------------------------------ */

describe('seedFicheVisibilityAdmin — cube-dependent différé (anti-saut C.4)', () => {
  it('clés cube-dependent identifiées', () => {
    expect(isFicheCubeDependent('waffleStatuts')).toBe(true)
    expect(isFicheCubeDependent('heatmapGroupe')).toBe(true)
    expect(isFicheCubeDependent('bumpFamilles')).toBe(true) // story 18-45 — repli cube /structure
    expect(isFicheCubeDependent('areaBumpFamilles')).toBe(true) // story 18-46 — repli cube /structure
    expect(isFicheCubeDependent('groupes')).toBe(true) // story 18-47 — repli saisonnaliteGroupe verbatim
    expect(isFicheCubeDependent('phenologie')).toBe(false)
    expect(isFicheCubeDependent('fiche.kpi')).toBe(false)
  })

  it('taxon : seed de montage SANS le cluster cube', () => {
    const seed = seedFicheVisibilityAdmin('taxon', {}, [])
    expect(seed.statsOrder.every((k) => !isFicheCubeDependent(k))).toBe(true)
  })
})

/* ------------------------------------------------------------------ */
/* Application des gates → composition statsOrder                      */
/* ------------------------------------------------------------------ */

describe('ficheComposeStatsOrder — gates appliqués AVANT composition (AC8, A.10)', () => {
  it('gate hiérarchique faux (rang famille) → sunburst/treemap absents', () => {
    const order = ficheComposeStatsOrder(
      'taxon',
      { visible_by_default: { sunburstTaxo: true, treemapTaxo: true } }, ordreHistoriqueFiche({ visible_by_default: { sunburstTaxo: true, treemapTaxo: true } }),
      { statutsEspeces: [], structureEspeces: structureDeep(), structureSaison: saison, rang: 'famille' })
    expect(order).not.toContain('sunburstTaxo')
    expect(order).not.toContain('treemapTaxo')
  })

  it('gate hiérarchique vrai (rang classe, arbre profond) → sunburst présent', () => {
    const order = ficheComposeStatsOrder(
      'taxon',
      { visible_by_default: { sunburstTaxo: true } }, ordreHistoriqueFiche({ visible_by_default: { sunburstTaxo: true } }),
      { statutsEspeces: [], structureEspeces: structureDeep(), structureSaison: saison, rang: 'classe' })
    expect(order).toContain('sunburstTaxo')
  })

  // Bascule déférée 16-11 : les clés cube ne sont PAS au défaut → on les force visibles par
  // admin (`visible_by_default`) pour exercer leur composition/gate.
  const CUBE_VISIBLE = { visible_by_default: { listesRouges: true, waffleStatuts: true, heatmapGroupe: true } }

  /**
   * Story `backlog-statuts-c3` — sous le seuil de masse, ABSENCE PURE : plus aucune clé de
   * remplacement n'est poussée.
   *
   * ⚠️ L'assertion porte sur la FORME (« rien qui ne soit du catalogue »), pas sur un
   * identifiant nommé. Deux raisons : l'identifiant supprimé ne peut plus être importé, et
   * surtout une mention réintroduite sous un AUTRE nom — le geste naturel de qui trouve le
   * vide inélégant — doit rougir ici aussi. Une clé synthétique ne rend rien, mais elle
   * occupe une case de la grille (`renderedStatsOrder.map` enveloppe chaque clé dans un
   * `<div>` porteur de son `colSpan`) : elle laisserait un trou plein écran, silencieux.
   */
  const horsCatalogue = (order: readonly string[]): string[] => {
    const catalogue = new Set(ficheRenderableVisus('taxon', CUBE_VISIBLE, ordreHistoriqueFiche(CUBE_VISIBLE), 'classe'))
    return order.filter((k) => !catalogue.has(k))
  }

  it('masse-statuts insuffisante (<5 à statut) → waffle absent, et RIEN ne le remplace', () => {
    const order = ficheComposeStatsOrder('taxon', CUBE_VISIBLE, ordreHistoriqueFiche(CUBE_VISIBLE), {
      statutsEspeces: statutsCube(2, 10), // 2 à statut sur 10 → gate faux
      structureEspeces: [],
      structureSaison: [],
      rang: 'classe',
    })
    expect(order).not.toContain('waffleStatuts')
    expect(horsCatalogue(order)).toEqual([])
  })

  it('masse-statuts suffisante (≥5 à statut) → waffle présent', () => {
    const order = ficheComposeStatsOrder('taxon', CUBE_VISIBLE, ordreHistoriqueFiche(CUBE_VISIBLE), {
      statutsEspeces: statutsCube(6, 20),
      structureEspeces: [],
      structureSaison: [],
      rang: 'classe',
    })
    expect(order).toContain('waffleStatuts')
    expect(horsCatalogue(order)).toEqual([])
  })

  it('cube absent (42P01 → vide) → les stats consommatrices disparaissent dignement, pas de crash', () => {
    const order = ficheComposeStatsOrder('taxon', CUBE_VISIBLE, ordreHistoriqueFiche(CUBE_VISIBLE), emptyCube)
    expect(order).not.toContain('listesRouges')
    expect(order).not.toContain('waffleStatuts')
    expect(order).not.toContain('heatmapGroupe')
    expect(horsCatalogue(order)).toEqual([]) // rien de synthétique sur cube absent non plus
    // mais les clés du défaut promu restent
    expect(order).toContain('fiche.kpi')
    expect(order).toContain('phenologie')
  })

  it('espèce : pas de cluster cube → renvoie le défaut promu tel quel', () => {
    const order = ficheComposeStatsOrder('espece', {}, [], emptyCube)
    expect(order).toContain('fiche.kpi')
    expect(order).toContain('phenologie')
    // une stat promue forcée visible apparaît aussi (catalogue résolu)
    const withPromoted = ficheComposeStatsOrder('espece', { visible_by_default: { phenologie: true } }, ordreHistoriqueFiche({ visible_by_default: { phenologie: true } }), emptyCube)
    expect(withPromoted).toContain('phenologie')
  })
})

/* ------------------------------------------------------------------ */
/* story 18-47 — gate groupes (rang phylum + cardinalité group2)       */
/* ------------------------------------------------------------------ */

describe('story 18-47 — gate groupes (minRang phylum + cardinalité group2 ≥ 2)', () => {
  const saison2: TaxonSaisonGroupePoint[] = [
    { mois_obs: 5, group2_inpn: 'Oiseaux', nb_obs: 10 },
    { mois_obs: 6, group2_inpn: 'Insectes', nb_obs: 5 },
  ]
  // phylum mono-group2 (ex. Bryophyta) : passe minRang:'phylum' mais dégénère en bulle unique.
  const saison1: TaxonSaisonGroupePoint[] = [{ mois_obs: 5, group2_inpn: 'Mousses', nb_obs: 10 }]
  const VISIBLE = { visible_by_default: { groupes: true } }

  it('AC7 — catalogue : groupes visible règne+phylum, masqué classe/ordre/famille (défaut minRang phylum)', () => {
    expect(ficheRenderableVisus('taxon', {}, [], 'regne')).toContain('groupes')
    expect(ficheRenderableVisus('taxon', {}, [], 'phylum')).toContain('groupes')
    expect(ficheRenderableVisus('taxon', {}, [], 'classe')).not.toContain('groupes')
    expect(ficheRenderableVisus('taxon', {}, [], 'ordre')).not.toContain('groupes')
    expect(ficheRenderableVisus('taxon', {}, [], 'famille')).not.toContain('groupes')
  })

  it('AC7 — override admin min_rang.groupes=classe ⇒ visible dès la classe', () => {
    const cfg: AdminVisuConfig = { min_rang: { groupes: 'classe' } }
    expect(ficheRenderableVisus('taxon', cfg, ordreHistoriqueFiche(cfg), 'classe')).toContain('groupes')
    expect(ficheRenderableVisus('taxon', cfg, ordreHistoriqueFiche(cfg), 'ordre')).not.toContain('groupes')
  })

  it('AC9 — phylum + cardinalité group2 ≥ 2 ⇒ groupes présent', () => {
    const order = ficheComposeStatsOrder('taxon', VISIBLE, ordreHistoriqueFiche(VISIBLE), {
      statutsEspeces: [], structureEspeces: [], structureSaison: saison2, rang: 'phylum',
    })
    expect(order).toContain('groupes')
  })

  it('AC9 — phylum mono-group2 (Bryophyta) ⇒ groupes masqué (gate cardinalité, ABSENCE pure)', () => {
    const order = ficheComposeStatsOrder('taxon', VISIBLE, ordreHistoriqueFiche(VISIBLE), {
      statutsEspeces: [], structureEspeces: [], structureSaison: saison1, rang: 'phylum',
    })
    expect(order).not.toContain('groupes')
  })

  it('AC7 — groupes masqué dès la classe même avec cardinalité ≥ 2 (le gate rang prime)', () => {
    const order = ficheComposeStatsOrder('taxon', VISIBLE, ordreHistoriqueFiche(VISIBLE), {
      statutsEspeces: [], structureEspeces: [], structureSaison: saison2, rang: 'classe',
    })
    expect(order).not.toContain('groupes')
  })
})

/* ------------------------------------------------------------------ */
/* story 18-50 — gate swarmplotEspeces (rang phylum + cardinalité group2) */
/* ------------------------------------------------------------------ */

describe('story 18-50 — gate swarmplotEspeces (minRang phylum + cardinalité group2 ≥ 2)', () => {
  const saison2: TaxonSaisonGroupePoint[] = [
    { mois_obs: 5, group2_inpn: 'Oiseaux', nb_obs: 10 },
    { mois_obs: 6, group2_inpn: 'Insectes', nb_obs: 5 },
  ]
  // phylum mono-group2 (ex. Bryophyta) : passe minRang:'phylum' mais dégénère en colonne unique.
  const saison1: TaxonSaisonGroupePoint[] = [{ mois_obs: 5, group2_inpn: 'Mousses', nb_obs: 10 }]
  const VISIBLE = { visible_by_default: { swarmplotEspeces: true } }

  it('AC7 — catalogue : swarmplotEspeces visible règne+phylum, masqué classe/ordre/famille (défaut minRang phylum)', () => {
    expect(ficheRenderableVisus('taxon', {}, [], 'regne')).toContain('swarmplotEspeces')
    expect(ficheRenderableVisus('taxon', {}, [], 'phylum')).toContain('swarmplotEspeces')
    expect(ficheRenderableVisus('taxon', {}, [], 'classe')).not.toContain('swarmplotEspeces')
    expect(ficheRenderableVisus('taxon', {}, [], 'ordre')).not.toContain('swarmplotEspeces')
    expect(ficheRenderableVisus('taxon', {}, [], 'famille')).not.toContain('swarmplotEspeces')
  })

  it('AC7 — override admin min_rang.swarmplotEspeces=classe ⇒ visible dès la classe', () => {
    const cfg: AdminVisuConfig = { min_rang: { swarmplotEspeces: 'classe' } }
    expect(ficheRenderableVisus('taxon', cfg, ordreHistoriqueFiche(cfg), 'classe')).toContain('swarmplotEspeces')
    expect(ficheRenderableVisus('taxon', cfg, ordreHistoriqueFiche(cfg), 'ordre')).not.toContain('swarmplotEspeces')
  })

  it('AC9 — phylum + cardinalité group2 ≥ 2 ⇒ swarmplotEspeces présent', () => {
    const order = ficheComposeStatsOrder('taxon', VISIBLE, ordreHistoriqueFiche(VISIBLE), {
      statutsEspeces: [], structureEspeces: [], structureSaison: saison2, rang: 'phylum',
    })
    expect(order).toContain('swarmplotEspeces')
  })

  it('AC9 — phylum mono-group2 (Bryophyta) ⇒ swarmplotEspeces masqué (gate cardinalité, ABSENCE pure)', () => {
    const order = ficheComposeStatsOrder('taxon', VISIBLE, ordreHistoriqueFiche(VISIBLE), {
      statutsEspeces: [], structureEspeces: [], structureSaison: saison1, rang: 'phylum',
    })
    expect(order).not.toContain('swarmplotEspeces')
  })

  it('AC7 — swarmplotEspeces masqué dès la classe même avec cardinalité ≥ 2 (le gate rang prime)', () => {
    const order = ficheComposeStatsOrder('taxon', VISIBLE, ordreHistoriqueFiche(VISIBLE), {
      statutsEspeces: [], structureEspeces: [], structureSaison: saison2, rang: 'classe',
    })
    expect(order).not.toContain('swarmplotEspeces')
  })
})

/* ------------------------------------------------------------------ */
/* story 18-56 — gate topEspeces (PAS de minRang + cardinalité espèce ≥ 2) */
/* ------------------------------------------------------------------ */

describe('story 18-56 — gate topEspeces (PAS de minRang ; cardinalité espèce ≥ 2)', () => {
  const sEsp = (cd: string): TaxonStructureEspece => ({
    cd_ref: cd, nom_valide: `Sp ${cd}`, nom_vern: null, group2_inpn: 'Oiseaux',
    famille: 'Turdidae', ordre: null, classe: null, phylum: null, regne: null,
    annees: [{ an_obs: 2020, nb_obs: 10 }],
  })
  const especes2 = [sEsp('1'), sEsp('2')] // ≥ 2 cd_ref distincts
  const especes1 = [sEsp('1')] // taxon mono-spécifique (1 cd_ref) → dégénéré
  const VISIBLE = { visible_by_default: { topEspeces: true } }

  it('AC6 — catalogue : topEspeces visible à TOUS les rangs supra (aucun minRang)', () => {
    for (const rang of ['regne', 'phylum', 'classe', 'ordre', 'famille'] as const) {
      expect(ficheRenderableVisus('taxon', {}, [], rang), `rang ${rang}`).toContain('topEspeces')
    }
  })

  it('AC6 — contexte ESPÈCE : topEspeces N/A (availableContexts:[taxon])', () => {
    expect(ficheRenderableVisus('espece', {}, [], undefined as never)).not.toContain('topEspeces')
  })

  it('AC8 — ≥ 2 espèces distinctes ⇒ topEspeces présent (compose)', () => {
    const order = ficheComposeStatsOrder('taxon', VISIBLE, ordreHistoriqueFiche(VISIBLE), {
      statutsEspeces: [], structureEspeces: especes2, structureSaison: [], rang: 'ordre',
    })
    expect(order).toContain('topEspeces')
  })

  it('AC8 — taxon mono-spécifique (1 cd_ref) ⇒ topEspeces masqué (gate cardinalité, ABSENCE pure)', () => {
    const order = ficheComposeStatsOrder('taxon', VISIBLE, ordreHistoriqueFiche(VISIBLE), {
      statutsEspeces: [], structureEspeces: especes1, structureSaison: [], rang: 'famille',
    })
    expect(order).not.toContain('topEspeces')
  })
})

/* ------------------------------------------------------------------ */
/* story 18-52 — gate chordStatuts (rang phylum + DOUBLE gate group2 + hasStatuts) */
/* ------------------------------------------------------------------ */

describe('story 18-52 — gate chordStatuts (minRang phylum + cardinalité group2 ≥ 2 ET ≥ 1 statut LR)', () => {
  const saison2: TaxonSaisonGroupePoint[] = [
    { mois_obs: 5, group2_inpn: 'Oiseaux', nb_obs: 10 },
    { mois_obs: 6, group2_inpn: 'Insectes', nb_obs: 5 },
  ]
  // phylum mono-group2 (ex. Bryophyta) : passe minRang:'phylum' mais dégénère en arc unique.
  const saison1: TaxonSaisonGroupePoint[] = [{ mois_obs: 5, group2_inpn: 'Mousses', nb_obs: 10 }]
  const STATUTS: TaxonStatutCubeEspece[] = [
    { cd_ref: '1', group2_inpn: 'Oiseaux', lrCode: 'VU', protege: false, znieff: false, annees: [] },
  ]
  const VISIBLE = { visible_by_default: { chordStatuts: true } }

  it('AC7 — catalogue : chordStatuts visible règne+phylum, masqué classe/ordre/famille (défaut minRang phylum)', () => {
    expect(ficheRenderableVisus('taxon', {}, [], 'regne')).toContain('chordStatuts')
    expect(ficheRenderableVisus('taxon', {}, [], 'phylum')).toContain('chordStatuts')
    expect(ficheRenderableVisus('taxon', {}, [], 'classe')).not.toContain('chordStatuts')
    expect(ficheRenderableVisus('taxon', {}, [], 'ordre')).not.toContain('chordStatuts')
    expect(ficheRenderableVisus('taxon', {}, [], 'famille')).not.toContain('chordStatuts')
  })

  it('AC7 — override admin min_rang.chordStatuts=classe ⇒ visible dès la classe', () => {
    const cfg: AdminVisuConfig = { min_rang: { chordStatuts: 'classe' } }
    expect(ficheRenderableVisus('taxon', cfg, ordreHistoriqueFiche(cfg), 'classe')).toContain('chordStatuts')
    expect(ficheRenderableVisus('taxon', cfg, ordreHistoriqueFiche(cfg), 'ordre')).not.toContain('chordStatuts')
  })

  it('AC9 — phylum + cardinalité group2 ≥ 2 + ≥ 1 statut LR ⇒ chordStatuts présent', () => {
    const order = ficheComposeStatsOrder('taxon', VISIBLE, ordreHistoriqueFiche(VISIBLE), {
      statutsEspeces: STATUTS, structureEspeces: [], structureSaison: saison2, rang: 'phylum',
    })
    expect(order).toContain('chordStatuts')
  })

  it('AC9 — phylum mono-group2 (Bryophyta) ⇒ chordStatuts masqué (gate cardinalité, ABSENCE pure)', () => {
    const order = ficheComposeStatsOrder('taxon', VISIBLE, ordreHistoriqueFiche(VISIBLE), {
      statutsEspeces: STATUTS, structureEspeces: [], structureSaison: saison1, rang: 'phylum',
    })
    expect(order).not.toContain('chordStatuts')
  })

  it('AC9 — phylum + cardinalité ≥ 2 MAIS aucun statut LR (cube statuts vide) ⇒ chordStatuts masqué (gate hasStatuts)', () => {
    const order = ficheComposeStatsOrder('taxon', VISIBLE, ordreHistoriqueFiche(VISIBLE), {
      statutsEspeces: [], structureEspeces: [], structureSaison: saison2, rang: 'phylum',
    })
    expect(order).not.toContain('chordStatuts')
  })

  // ⛔ **`fiche.repartitionLr` consomme le MÊME cube `/statuts` que ses deux voisines non gatées,
  // et son omission de `FICHE_STATUTS_NONGATED` était MUETTE.** Elle tombait dans le
  // `else { kept.push(key) }` et SURVIVAIT à un cube vide : `construireRepartitionLr([])` rend
  // `nbPresentes === 0`, le composant fait `return null` À L'INTÉRIEUR de son `<div>` de colonne,
  // et il reste une case PLEINE LARGEUR vide — exactement le « `return null` tardif qui laisserait
  // une demi-case orpheline » que le JSDoc de `ficheComposeStatsOrder` dit éviter. Chemin réel :
  // instance mdv sans `taxonomie.v_bdc_status` (la route rend `STATUTS_CUBE_VIDE` en 200, fallback
  // `PG_UNDEFINED` — INV-005) ⇒ `listesRouges`/`statutsReglementaires` disparaissent proprement et
  // celle-ci reste. Relevé en revue adverse.
  it('cube statuts VIDE ⇒ `fiche.repartitionLr` disparaît AVEC ses voisines (jamais une case orpheline)', () => {
    const vide = ficheComposeStatsOrder('taxon', VISIBLE, ordreHistoriqueFiche(VISIBLE), {
      statutsEspeces: [], structureEspeces: [], structureSaison: saison2, rang: 'classe',
    })
    expect(vide).not.toContain('fiche.repartitionLr')
    expect(vide).not.toContain('listesRouges')

    // …et elle est bien LÀ dès que le cube porte des espèces (sinon le test ci-dessus serait vert
    // pour la mauvaise raison — une clé absente du seed passerait aussi).
    const plein = ficheComposeStatsOrder('taxon', VISIBLE, ordreHistoriqueFiche(VISIBLE), {
      statutsEspeces: STATUTS, structureEspeces: [], structureSaison: saison2, rang: 'classe',
    })
    expect(plein).toContain('fiche.repartitionLr')
  })

  it('AC7 — chordStatuts masqué dès la classe même avec double gate satisfait (le gate rang prime)', () => {
    const order = ficheComposeStatsOrder('taxon', VISIBLE, ordreHistoriqueFiche(VISIBLE), {
      statutsEspeces: STATUTS, structureEspeces: [], structureSaison: saison2, rang: 'classe',
    })
    expect(order).not.toContain('chordStatuts')
  })
})

/* ------------------------------------------------------------------ */
/* story 18-53 — gate evolutionGroupes (rang phylum + cardinalité group2) */
/* ------------------------------------------------------------------ */

describe('story 18-53 — gate evolutionGroupes (minRang phylum + cardinalité group2 ≥ 2)', () => {
  const saison2: TaxonSaisonGroupePoint[] = [
    { mois_obs: 5, group2_inpn: 'Oiseaux', nb_obs: 10 },
    { mois_obs: 6, group2_inpn: 'Insectes', nb_obs: 5 },
  ]
  // phylum mono-group2 (ex. Bryophyta) : passe minRang:'phylum' mais dégénère en 1 série.
  const saison1: TaxonSaisonGroupePoint[] = [{ mois_obs: 5, group2_inpn: 'Mousses', nb_obs: 10 }]
  const VISIBLE = { visible_by_default: { evolutionGroupes: true } }

  it('AC8 — catalogue : evolutionGroupes visible règne+phylum, masqué classe/ordre/famille (défaut minRang phylum)', () => {
    expect(ficheRenderableVisus('taxon', {}, [], 'regne')).toContain('evolutionGroupes')
    expect(ficheRenderableVisus('taxon', {}, [], 'phylum')).toContain('evolutionGroupes')
    expect(ficheRenderableVisus('taxon', {}, [], 'classe')).not.toContain('evolutionGroupes')
    expect(ficheRenderableVisus('taxon', {}, [], 'ordre')).not.toContain('evolutionGroupes')
    expect(ficheRenderableVisus('taxon', {}, [], 'famille')).not.toContain('evolutionGroupes')
  })

  it('AC8 — override admin min_rang.evolutionGroupes=classe ⇒ visible dès la classe', () => {
    const cfg: AdminVisuConfig = { min_rang: { evolutionGroupes: 'classe' } }
    expect(ficheRenderableVisus('taxon', cfg, ordreHistoriqueFiche(cfg), 'classe')).toContain('evolutionGroupes')
    expect(ficheRenderableVisus('taxon', cfg, ordreHistoriqueFiche(cfg), 'ordre')).not.toContain('evolutionGroupes')
  })

  it('AC10 — phylum + cardinalité group2 ≥ 2 ⇒ evolutionGroupes présent', () => {
    const order = ficheComposeStatsOrder('taxon', VISIBLE, ordreHistoriqueFiche(VISIBLE), {
      statutsEspeces: [], structureEspeces: [], structureSaison: saison2, rang: 'phylum',
    })
    expect(order).toContain('evolutionGroupes')
  })

  it('AC10 — phylum mono-group2 (Bryophyta) ⇒ evolutionGroupes masqué (gate cardinalité, ABSENCE pure)', () => {
    const order = ficheComposeStatsOrder('taxon', VISIBLE, ordreHistoriqueFiche(VISIBLE), {
      statutsEspeces: [], structureEspeces: [], structureSaison: saison1, rang: 'phylum',
    })
    expect(order).not.toContain('evolutionGroupes')
  })

  it('AC8 — evolutionGroupes masqué dès la classe même avec cardinalité ≥ 2 (le gate rang prime)', () => {
    const order = ficheComposeStatsOrder('taxon', VISIBLE, ordreHistoriqueFiche(VISIBLE), {
      statutsEspeces: [], structureEspeces: [], structureSaison: saison2, rang: 'classe',
    })
    expect(order).not.toContain('evolutionGroupes')
  })

  it('AC9 — evolutionGroupes JAMAIS dans le seed défaut taxon (defaultVisible:false)', () => {
    expect(FICHE_DEFAULT_VISIBLE.taxon.has('evolutionGroupes')).toBe(false)
  })
})

/* ------------------------------------------------------------------ */
/* getColSpan fiche                                                    */
/* ------------------------------------------------------------------ */

describe('ficheGetColSpan — parité half/full sur l\'ensemble RENDU (AC7)', () => {
  // résolveur de largeur de test (2 half + 1 full)
  const widthOf = (k: string): 'half' | 'full' | undefined =>
    ({ h1: 'half', h2: 'half', h3: 'half', f1: 'full' } as Record<string, 'half' | 'full'>)[k]

  it('full → 2 colonnes', () => {
    expect(ficheGetColSpan(['f1', 'h1', 'h2'], 'f1', widthOf)).toBe('col-span-1 lg:col-span-2')
  })

  it('2 half → chacun 1 colonne (pas d\'orphelin)', () => {
    const order = ['h1', 'h2']
    expect(ficheGetColSpan(order, 'h1', widthOf)).toBe('col-span-1')
    expect(ficheGetColSpan(order, 'h2', widthOf)).toBe('col-span-1')
  })

  it('3 half (impair) → le dernier orphelin prend 2 colonnes', () => {
    const order = ['h1', 'h2', 'h3']
    expect(ficheGetColSpan(order, 'h1', widthOf)).toBe('col-span-1')
    expect(ficheGetColSpan(order, 'h2', widthOf)).toBe('col-span-1')
    expect(ficheGetColSpan(order, 'h3', widthOf)).toBe('col-span-1 lg:col-span-2')
  })

  it('un demi gated (absent de statsOrder) ne crée pas de trou : parité recalculée sur 2 half restants', () => {
    // h3 masqué par un gate → statsOrder = [h1, h2] → parité paire, pas d\'orphelin.
    const gated = ['h1', 'h2']
    expect(ficheGetColSpan(gated, 'h1', widthOf)).toBe('col-span-1')
    expect(ficheGetColSpan(gated, 'h2', widthOf)).toBe('col-span-1')
  })

  // La largeur d'une clé inconnue reste `full` (défaut défensif de `ficheGetColSpan`) — le cas
  // était illustré par la mention synthétique, supprimée par `backlog-statuts-c3`. On garde la
  // propriété, sur une clé quelconque : c'est elle qui protège la parité half/full.
  it('largeur inconnue (clé hors registre) → full', () => {
    expect(ficheGetColSpan(['__inconnue'], '__inconnue', widthOf)).toBe('col-span-1 lg:col-span-2')
  })
})

describe('FICHE_PROMOTED_KEYS — périmètre rendable (15 charts 16-5/16-6 + 18-45 + 18-46 + 18-47 + 18-49 + 18-50 + 18-51 + 18-52 + 18-53 + 18-54 + 18-55 + 18-56 + 18-57)', () => {
  it('contient exactement les 26 clés ayant une présentation+adaptateur', () => {
    expect(new Set(FICHE_PROMOTED_KEYS)).toEqual(
      new Set([
        'phenologie', 'radialBarPheno', 'observationsAnnuelles', 'richesseAnnuelle', 'calendarObs',
        'heatmapGroupe', 'sunburstTaxo', 'treemapTaxo',
        'listesRouges', 'statutsReglementaires', 'waffleStatuts', 'sankeyGroupesStatuts', 'bumpStatutsLR',
        // story 18-45 — `bumpFamilles` porté en fiche taxon (présentation pure + sélecteur + binding).
        'bumpFamilles',
        // story 18-46 — `areaBumpFamilles` (streamgraph volume) porté en fiche taxon.
        'areaBumpFamilles',
        // story 18-47 — `groupes` (circle-packing par group2_inpn) porté en fiche taxon.
        'groupes',
        // story 18-55 — `pieGroupes` (camembert par group2_inpn) porté en fiche taxon (jumeau de `groupes`).
        'pieGroupes',
        // story 18-49 — `scatterRichesse` (richesse vs abondance par famille) porté en fiche taxon.
        'scatterRichesse',
        // story 18-50 — `swarmplotEspeces` (distribution individuelle espèces) porté en fiche taxon.
        'swarmplotEspeces',
        // story 18-51 — `radarComparaison` (profil biodiversité, séries = familles) porté en fiche taxon (display-only).
        'radarComparaison',
        // story 18-52 — `chordStatuts` (Groupes × Statuts LR) porté en fiche taxon (deux axes possédés).
        'chordStatuts',
        // story 18-53 — `evolutionGroupes` (stream group2_inpn × année) porté en fiche taxon (deux axes possédés).
        'evolutionGroupes',
        // story 18-54 — `funnelFraicheur` (entonnoir fraîcheur, espèces distinctes) PLACÉ en fiche taxon.
        // 16-8 avait livré présentation+case+adaptateur mais OMIS le placement (case mort) → corrigé ici.
        'funnelFraicheur',
        // story 18-56 — `topEspeces` (top 15 espèces en barres) porté en fiche taxon (clic NAVIGUE vers /espece).
        'topEspeces',
        // story 18-57 — `effortRichesse` (ligne 2 séries normalisées, axe année) porté en fiche taxon (4ᵉ conso annuelFinal).
        'effortRichesse',
        // story 18-58 — `decouvertesAnnuelles` (histogramme, nouvelles espèces/an, axe année) porté en fiche taxon.
        'decouvertesAnnuelles',
      ]),
    )
  })
})
